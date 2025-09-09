// ECS Fargate component for school management app

import * as aws from '@pulumi/aws'
import * as pulumi from '@pulumi/pulumi'

const ECS_CPU = 512
const ECS_MEMORY = 1024

export interface EcsComponentArgs {
  vpcId: pulumi.Input<string>
  subnetIds: pulumi.Input<pulumi.Input<string>[]>
  publicSubnetIds: pulumi.Input<pulumi.Input<string>[]>
  executionRoleArn: pulumi.Input<string>
  taskRoleArn: pulumi.Input<string>
  ecrImageUrl: pulumi.Input<string>
  containerPort: number
  dbEndpoint: pulumi.Input<string>
  dbSecretArn: pulumi.Input<string>
  storageBucketName: pulumi.Input<string>
  environment: string
  namePrefix: string
}

export class EcsComponent extends pulumi.ComponentResource {
  public readonly cluster: aws.ecs.Cluster
  public readonly service: aws.ecs.Service
  public readonly taskDefinition: aws.ecs.TaskDefinition
  public readonly alb: aws.lb.LoadBalancer
  public readonly albDnsName: pulumi.Output<string>
  public readonly serviceSecurityGroupId: pulumi.Output<string>

  constructor(name: string, args: EcsComponentArgs, opts?: pulumi.ComponentResourceOptions) {
    super('school-mgmt:aws:EcsComponent', name, args, opts)

    const resourceOpts = { parent: this }

    // ECS Cluster with container insights for monitoring
    this.cluster = new aws.ecs.Cluster(
      `${args.namePrefix}-cluster`,
      {
        name: `${args.namePrefix}-cluster`,
        settings: [
          {
            name: 'containerInsights',
            value: 'enabled', // Production monitoring
          },
        ],
        tags: {
          Environment: args.environment,
          Component: 'ECS',
          ManagedBy: 'Pulumi',
        },
      },
      resourceOpts
    )

    // Security groups
    const albSecurityGroup = new aws.ec2.SecurityGroup(
      `${args.namePrefix}-alb-sg`,
      {
        name: `${args.namePrefix}-alb-sg`,
        vpcId: args.vpcId,
        ingress: [
          {
            protocol: 'tcp',
            fromPort: 80,
            toPort: 80,
            cidrBlocks: ['0.0.0.0/0'],
          },
          {
            protocol: 'tcp',
            fromPort: 443,
            toPort: 443,
            cidrBlocks: ['0.0.0.0/0'],
          },
        ],
        egress: [
          {
            protocol: '-1',
            fromPort: 0,
            toPort: 0,
            cidrBlocks: ['0.0.0.0/0'],
          },
        ],
        tags: {
          Environment: args.environment,
          Component: 'ALB-SecurityGroup',
        },
      },
      resourceOpts
    )

    const serviceSecurityGroup = new aws.ec2.SecurityGroup(
      `${args.namePrefix}-service-sg`,
      {
        name: `${args.namePrefix}-service-sg`,
        vpcId: args.vpcId,
        description: 'Allow traffic from ALB to ECS service',
        ingress: [
          {
            protocol: 'tcp',
            fromPort: args.containerPort,
            toPort: args.containerPort,
            securityGroups: [albSecurityGroup.id],
            description: 'HTTP from ALB',
          },
        ],
        egress: [
          {
            protocol: '-1',
            fromPort: 0,
            toPort: 0,
            cidrBlocks: ['0.0.0.0/0'],
            description: 'All outbound for internet access',
          },
        ],
        tags: {
          Environment: args.environment,
          Component: 'ECS-SecurityGroup',
        },
      },
      resourceOpts
    )

    this.serviceSecurityGroupId = serviceSecurityGroup.id

    // ALB
    this.alb = new aws.lb.LoadBalancer(
      `${args.namePrefix}-alb`,
      {
        name: `${args.namePrefix}-alb`,
        loadBalancerType: 'application',
        securityGroups: [albSecurityGroup.id],
        subnets: args.publicSubnetIds,
        enableDeletionProtection: args.environment === 'production',
        accessLogs: {
          bucket: args.storageBucketName,
          prefix: 'alb-logs',
          enabled: true,
        },
        tags: {
          Environment: args.environment,
          Component: 'LoadBalancer',
        },
      },
      resourceOpts
    )

    this.albDnsName = this.alb.dnsName

    // Target group
    const targetGroup = new aws.lb.TargetGroup(
      `${args.namePrefix}-tg`,
      {
        name: `${args.namePrefix}-tg`,
        port: args.containerPort,
        protocol: 'HTTP',
        targetType: 'ip',
        vpcId: args.vpcId,
        healthCheck: {
          enabled: true,
          path: '/health', // Application health endpoint
          matcher: '200',
          port: args.containerPort.toString(),
          protocol: 'HTTP',
          interval: 30,
          timeout: 10,
          healthyThreshold: 2,
          unhealthyThreshold: 3,
        },
        deregistrationDelay: 30, // Fast deployment cycles
        tags: {
          Environment: args.environment,
          Component: 'TargetGroup',
        },
      },
      resourceOpts
    )

    // ALB listener
    new aws.lb.Listener(
      `${args.namePrefix}-alb-listener`,
      {
        loadBalancerArn: this.alb.arn,
        port: 80,
        protocol: 'HTTP',
        defaultActions: [
          {
            type: 'forward',
            targetGroupArn: targetGroup.arn,
          },
        ],
      },
      resourceOpts
    )

    // Log group
    const logGroupName = `/ecs/${args.namePrefix}`
    const logGroup = new aws.cloudwatch.LogGroup(
      `${args.namePrefix}-logs`,
      {
        name: logGroupName,
        retentionInDays: args.environment === 'production' ? 30 : 7,
        tags: {
          Environment: args.environment,
          Component: 'Logging',
        },
      },
      resourceOpts
    )

    // Task definition
    this.taskDefinition = new aws.ecs.TaskDefinition(
      `${args.namePrefix}-task`,
      {
        family: `${args.namePrefix}-backend`,
        networkMode: 'awsvpc',
        cpu: ECS_CPU.toString(),
        memory: ECS_MEMORY.toString(),
        requiresCompatibilities: ['FARGATE'],
        executionRoleArn: args.executionRoleArn,
        taskRoleArn: args.taskRoleArn,
        runtimePlatform: {
          operatingSystemFamily: 'LINUX',
          cpuArchitecture: 'X86_64',
        },
        containerDefinitions: pulumi
          .all([args.dbEndpoint, args.dbSecretArn, args.ecrImageUrl, args.storageBucketName])
          .apply(([dbEndpoint, dbSecretArn, imageUrl, bucketName]) =>
            JSON.stringify([
              {
                name: 'backend',
                image: imageUrl,
                essential: true,
                portMappings: [
                  {
                    containerPort: args.containerPort,
                    protocol: 'tcp',
                  },
                ],
                environment: [
                  { name: 'NODE_ENV', value: args.environment },
                  { name: 'PORT', value: args.containerPort.toString() },
                  { name: 'PGHOST', value: dbEndpoint.split(':')[0] },
                  { name: 'PGPORT', value: '5432' },
                  { name: 'PGDATABASE', value: 'postgres' },
                  { name: 'TZ', value: 'Africa/Johannesburg' },
                  { name: 'AWS_REGION', value: aws.config.region },
                  { name: 'AWS_BUCKET_NAME', value: bucketName },
                  // Performance optimizations
                  { name: 'AWS_NODEJS_CONNECTION_REUSE_ENABLED', value: '1' },
                  { name: 'NODE_OPTIONS', value: '--max-old-space-size=768' },
                ],
                secrets: [
                  // DB credentials
                  { name: 'PGUSER', valueFrom: `${dbSecretArn}:username::` },
                  { name: 'PGPASSWORD', valueFrom: `${dbSecretArn}:password::` },
                  // App secrets
                  { name: 'JWT_SECRET', valueFrom: `arn:aws:ssm:${aws.config.region}:${aws.getCallerIdentity().then(id => id.accountId)}:parameter/${args.namePrefix}/jwt-secret` },
                ],
                logConfiguration: {
                  logDriver: 'awslogs',
                  options: {
                    'awslogs-group': logGroupName,
                    'awslogs-region': aws.config.region,
                    'awslogs-stream-prefix': 'ecs',
                  },
                },
                healthCheck: {
                  command: ['CMD-SHELL', 'curl -f http://localhost:3000/health || exit 1'],
                  interval: 30,
                  timeout: 5,
                  retries: 3,
                  startPeriod: 60,
                },
                // Production startup optimization
                command: [
                  'sh',
                  '-c',
                  'npm run migrate:deploy && npm start',
                ],
              },
            ])
          ),
        tags: {
          Environment: args.environment,
          Component: 'TaskDefinition',
        },
      },
      resourceOpts
    )

    // ECS Service with auto-scaling and deployment configuration
    this.service = new aws.ecs.Service(
      `${args.namePrefix}-service`,
      {
        name: `${args.namePrefix}-service`,
        cluster: this.cluster.arn,
        desiredCount: args.environment === 'production' ? 2 : 1,
        launchType: 'FARGATE',
        platformVersion: 'LATEST',
        taskDefinition: this.taskDefinition.arn,
        healthCheckGracePeriodSeconds: 180,
        deploymentConfiguration: {
          maximumPercent: 200,
          minimumHealthyPercent: 50,
          deploymentCircuitBreaker: {
            enable: true,
            rollback: true,
          },
        },
        networkConfiguration: {
          subnets: args.subnetIds,
          securityGroups: [serviceSecurityGroup.id],
          assignPublicIp: false
        },
        loadBalancers: [
          {
            targetGroupArn: targetGroup.arn,
            containerName: 'backend',
            containerPort: args.containerPort,
          },
        ],
        // Wait for target group to be ready
        dependsOn: [targetGroup],
        tags: {
          Environment: args.environment,
          Component: 'ECS-Service',
        },
      },
      resourceOpts
    )

    // Register outputs for use by other components
    super.registerOutputs({
      clusterArn: this.cluster.arn,
      serviceArn: this.service.arn,
      taskDefinitionArn: this.taskDefinition.arn,
      albDnsName: this.albDnsName,
      albArn: this.alb.arn,
      serviceSecurityGroupId: this.serviceSecurityGroupId,
    })
  }
}

// Export for use in other infrastructure modules
export default EcsComponent
