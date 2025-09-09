// Main infrastructure orchestration for school management system

import * as aws from '@pulumi/aws'
import * as pulumi from '@pulumi/pulumi'
import * as random from '@pulumi/random'

// Import components
import { VpcComponent } from './vpc-component'
import { RdsComponent } from './rds-component'
import { EcsComponent } from './ecs-component'

const namePrefix = 'school-mgmt'
const projectName = 'school-management'
const environment = 'production'
const commonTags = { Project: projectName, Environment: environment }

// Configuration
const config = new pulumi.Config()
const imageTag = process.env.IMAGE_TAG || 'latest'

// Random suffix for globally unique resource names
const bucketSuffix = new random.RandomId('bucket-suffix', { byteLength: 4 })

// ECR Repository for backend container images
const ecrRepository = new aws.ecr.Repository(`${namePrefix}-backend`, {
  name: `${namePrefix}-backend`,
  imageTagMutability: 'MUTABLE',
  imageScanningConfiguration: { scanOnPush: true },
  tags: commonTags,
})

// ECR Lifecycle Policy - keep images clean
new aws.ecr.LifecyclePolicy(`${namePrefix}-backend-lifecycle`, {
  repository: ecrRepository.name,
  policy: JSON.stringify({
    rules: [
      {
        rulePriority: 1,
        description: 'Keep last 10 production images',
        selection: {
          tagStatus: 'tagged',
          tagPrefixList: ['production'],
          countType: 'imageCountMoreThan',
          countNumber: 10,
        },
        action: { type: 'expire' },
      },
      {
        rulePriority: 2,
        description: 'Delete untagged images after 1 day',
        selection: {
          tagStatus: 'untagged',
          countType: 'sinceImagePushed',
          countUnit: 'days',
          countNumber: 1,
        },
        action: { type: 'expire' },
      },
    ],
  }),
})

// Create VPC - foundational networking
const vpc = new VpcComponent('vpc', {})

// IAM Roles for ECS
const ecsExecutionRole = new aws.iam.Role(`${namePrefix}-ecs-execution-role`, {
  assumeRolePolicy: JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Action: 'sts:AssumeRole',
        Effect: 'Allow',
        Principal: { Service: 'ecs-tasks.amazonaws.com' },
      },
    ],
  }),
  managedPolicyArns: [
    'arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy',
  ],
  tags: commonTags,
})

const ecsTaskRole = new aws.iam.Role(`${namePrefix}-ecs-task-role`, {
  assumeRolePolicy: JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Action: 'sts:AssumeRole',
        Effect: 'Allow',
        Principal: { Service: 'ecs-tasks.amazonaws.com' },
      },
    ],
  }),
  tags: commonTags,
})

// S3 policies for task role
new aws.iam.RolePolicyAttachment(`${namePrefix}-ecs-task-s3-policy`, {
  role: ecsTaskRole.name,
  policyArn: 'arn:aws:iam::aws:policy/AmazonS3FullAccess',
})

// Create RDS Database - isolated in database subnets
const rds = new RdsComponent('rds', {
  subnetIds: vpc.databaseSubnets.map(s => s.id),
  vpcId: vpc.vpc.id,
  vpcCidr: vpc.vpc.cidrBlock,
})

// Create S3 bucket for application storage
const storageBucket = new aws.s3.Bucket(`${namePrefix}-storage`, {
  bucket: pulumi.interpolate`${projectName}-${environment}-storage-${bucketSuffix.hex}`,
  tags: { ...commonTags, Name: `${namePrefix}-storage` },
})

// Block public access to storage bucket
new aws.s3.BucketPublicAccessBlock(`${namePrefix}-storage-pab`, {
  bucket: storageBucket.id,
  blockPublicAcls: true,
  blockPublicPolicy: true,
  ignorePublicAcls: true,
  restrictPublicBuckets: true,
})

// Create ECS Fargate service - the main application
const ecs = new EcsComponent('ecs', {
  vpcId: vpc.vpc.id,
  subnetIds: vpc.publicSubnets.map(s => s.id), // Public for internet access
  publicSubnetIds: vpc.publicSubnets.map(s => s.id),
  executionRoleArn: ecsExecutionRole.arn,
  taskRoleArn: ecsTaskRole.arn,
  ecrImageUrl: pulumi.interpolate`${ecrRepository.repositoryUrl}:${imageTag}`,
  containerPort: 5000,
  dbEndpoint: rds.instance.endpoint,
  dbSecretArn: rds.secret.arn,
  storageBucketName: storageBucket.bucket,
  environment: environment,
  namePrefix: namePrefix,
})

// Frontend S3 bucket for static site hosting
const frontendBucket = new aws.s3.Bucket(`${namePrefix}-frontend`, {
  bucket: pulumi.interpolate`${projectName}-${environment}-frontend-${bucketSuffix.hex}`,
  website: {
    indexDocument: 'index.html',
    errorDocument: 'index.html', // SPA routing
  },
  tags: { ...commonTags, Name: `${namePrefix}-frontend` },
})

// Allow public access for frontend bucket (static hosting)
new aws.s3.BucketPublicAccessBlock(`${namePrefix}-frontend-pab`, {
  bucket: frontendBucket.id,
  blockPublicAcls: false,
  blockPublicPolicy: false,
  ignorePublicAcls: false,
  restrictPublicBuckets: false,
})

// S3 bucket policy for public read access
new aws.s3.BucketPolicy(`${namePrefix}-frontend-policy`, {
  bucket: frontendBucket.id,
  policy: pulumi.interpolate`{
    "Version": "2012-10-17",
    "Statement": [
      {
        "Sid": "PublicReadGetObject",
        "Effect": "Allow",
        "Principal": "*",
        "Action": "s3:GetObject",
        "Resource": "${frontendBucket.arn}/*"
      }
    ]
  }`,
})

// CloudFront CDN for frontend
const cloudfront = new aws.cloudfront.Distribution(`${namePrefix}-cdn`, {
  origins: [
    {
      domainName: frontendBucket.bucketRegionalDomainName,
      originId: 'frontend-s3',
      s3OriginConfig: {
        originAccessIdentity: '',
      },
    },
    {
      domainName: ecs.albDnsName,
      originId: 'backend-alb',
      customOriginConfig: {
        httpPort: 80,
        httpsPort: 443,
        originProtocolPolicy: 'http-only',
        originSslProtocols: ['TLSv1.2'],
      },
    },
  ],
  defaultCacheBehavior: {
    targetOriginId: 'frontend-s3',
    viewerProtocolPolicy: 'redirect-to-https',
    allowedMethods: ['GET', 'HEAD'],
    cachedMethods: ['GET', 'HEAD'],
    compress: true,
    forwardedValues: {
      queryString: false,
      cookies: { forward: 'none' },
    },
  },
  orderedCacheBehaviors: [
    {
      pathPattern: '/api/*',
      targetOriginId: 'backend-alb',
      viewerProtocolPolicy: 'redirect-to-https',
      allowedMethods: ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'],
      cachedMethods: ['GET', 'HEAD'],
      compress: true,
      forwardedValues: {
        queryString: true,
        headers: ['*'],
        cookies: { forward: 'all' },
      },
    },
  ],
  enabled: true,
  defaultRootObject: 'index.html',
  customErrorResponses: [
    {
      errorCode: 404,
      responseCode: 200,
      responsePagePath: '/index.html', // SPA fallback
    },
  ],
  restrictions: {
    geoRestriction: { restrictionType: 'none' },
  },
  viewerCertificate: {
    cloudfrontDefaultCertificate: true,
  },
  tags: commonTags,
})

// Export key values for other stacks or scripts
export const outputs = {
  // Networking
  vpcId: vpc.vpc.id,
  publicSubnetIds: pulumi.all(vpc.publicSubnets.map(s => s.id)),
  privateSubnetIds: pulumi.all(vpc.privateSubnets.map(s => s.id)),
  databaseSubnetIds: pulumi.all(vpc.databaseSubnets.map(s => s.id)),

  // Container Registry
  ecrRepositoryUrl: ecrRepository.repositoryUrl,
  ecrRepositoryName: ecrRepository.name,

  // Database
  dbEndpoint: rds.instance.endpoint,
  dbPort: rds.instance.port,
  dbSecretArn: rds.secret.arn,

  // Application
  albDnsName: ecs.albDnsName,
  ecsClusterName: ecs.cluster.name,
  ecsServiceName: ecs.service.name,

  // Storage
  storageBucketName: storageBucket.bucket,
  frontendBucketName: frontendBucket.bucket,

  // CDN
  cloudfrontDistributionId: cloudfront.id,
  cloudfrontDistributionDomain: cloudfront.domainName,

  // Configuration
  environment: environment,
  projectName: projectName,
}

// Individual exports for CLI access
export const backendUrl = pulumi.interpolate`https://${cloudfront.domainName}`
export const frontendUrl = pulumi.interpolate`https://${cloudfront.domainName}`
export const ecrRepositoryUrl = ecrRepository.repositoryUrl
export const dbEndpoint = rds.instance.endpoint
