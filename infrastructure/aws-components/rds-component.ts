// RDS PostgreSQL component with security and backup configuration

import * as aws from '@pulumi/aws'
import * as pulumi from '@pulumi/pulumi'
import * as random from '@pulumi/random'

export interface RdsComponentArgs {
  subnetIds: pulumi.Input<pulumi.Input<string>[]>
  vpcId: pulumi.Input<string>
  vpcCidr: pulumi.Input<string>
  namePrefix: string
  environment: string
  additionalTags?: Record<string, string>
}

export class RdsComponent extends pulumi.ComponentResource {
  public readonly securityGroup: aws.ec2.SecurityGroup
  public readonly subnetGroup: aws.rds.SubnetGroup
  public readonly instance: aws.rds.Instance
  public readonly secret: aws.secretsmanager.Secret

  constructor(name: string, args: RdsComponentArgs, opts?: pulumi.ComponentResourceOptions) {
    super('school-mgmt:aws:RdsComponent', name, args, opts)

    const resourceOpts = { parent: this }
    const namePrefix = args.namePrefix
    const commonTags = {
      Project: 'school-management',
      Environment: args.environment,
      ...args.additionalTags
    }

    // Generate secure random password
    const dbPassword = new random.RandomPassword(
      `${namePrefix}-db-password`,
      {
        length: 16,
        special: true,
        overrideSpecial: '!#$%&*()-_=+[]{}<>:?', // Exclude problematic chars
      },
      { ...resourceOpts, protect: true }
    )

    // Store credentials in AWS Secrets Manager
    this.secret = new aws.secretsmanager.Secret(
      `${namePrefix}-db-secret`,
      {
        name: `school-mgmt/production/db-credentials`,
        description: 'PostgreSQL master credentials',
        tags: commonTags,
      },
      { ...resourceOpts, protect: true }
    )

    new aws.secretsmanager.SecretVersion(
      `${namePrefix}-db-secret-version`,
      {
        secretId: this.secret.id,
        secretString: pulumi.interpolate`{"username":"postgres","password":"${dbPassword.result}"}`,
      },
      { ...resourceOpts, protect: true }
    )

    // Security Group - only allow database access from VPC
    this.securityGroup = new aws.ec2.SecurityGroup(
      `${namePrefix}-db-sg`,
      {
        name: `${namePrefix}-db-sg`,
        description: 'Security group for RDS PostgreSQL database',
        vpcId: args.vpcId,
        ingress: [
          {
            description: 'PostgreSQL from VPC',
            fromPort: 5432,
            toPort: 5432,
            protocol: 'tcp',
            cidrBlocks: [args.vpcCidr], // Only allow access from within VPC
          },
        ],
        egress: [], // No outbound access needed
        tags: {
          ...commonTags,
          Name: `${namePrefix}-db-sg`,
        },
      },
      resourceOpts
    )

    // Database Subnet Group - spans multiple AZs for high availability
    this.subnetGroup = new aws.rds.SubnetGroup(
      `${namePrefix}-db-subnet-group`,
      {
        name: `${namePrefix}-db-subnet-group`,
        description: 'Database subnet group for RDS',
        subnetIds: args.subnetIds,
        tags: {
          ...commonTags,
          Name: `${namePrefix}-db-subnet-group`,
        },
      },
      resourceOpts
    )

    // RDS Parameter Group for performance tuning
    const parameterGroup = new aws.rds.ParameterGroup(
      `${namePrefix}-db-params`,
      {
        family: 'postgres15',
        name: `${namePrefix}-postgres15-params`,
        description: 'Parameter group for PostgreSQL 15',
        parameters: [
          {
            name: 'shared_preload_libraries',
            value: 'pg_stat_statements',
          },
          {
            name: 'log_statement',
            value: 'all',
          },
          {
            name: 'log_min_duration_statement',
            value: '1000', // Log queries taking more than 1 second
          },
        ],
        tags: commonTags,
      },
      resourceOpts
    )

    // Main RDS Instance
    this.instance = new aws.rds.Instance(
      `${namePrefix}-db`,
      {
        identifier: `${namePrefix}-postgres`,

        // Engine and Version
        engine: 'postgres',
        engineVersion: '15.4',

        // Instance Configuration
        instanceClass: 'db.t3.micro', // Right-sized for school workload
        allocatedStorage: 20,
        maxAllocatedStorage: 40, // Auto-scaling storage
        storageType: 'gp2',
        storageEncrypted: true,

        // Database Configuration
        dbName: 'school_mgmt',
        username: 'postgres',
        password: dbPassword.result,
        port: 5432,

        // Networking and Security
        dbSubnetGroupName: this.subnetGroup.name,
        vpcSecurityGroupIds: [this.securityGroup.id],
        publiclyAccessible: false, // Private database

        // High Availability and Backup
        multiAz: true, // Multi-AZ for production
        backupRetentionPeriod: 7, // 7 days of automated backups
        backupWindow: '03:00-04:00', // 3-4 AM UTC backup window
        maintenanceWindow: 'sun:04:00-sun:05:00', // Sunday 4-5 AM UTC

        // Performance and Monitoring
        parameterGroupName: parameterGroup.name,
        monitoringInterval: 60, // Enhanced monitoring every minute
        performanceInsightsEnabled: true,
        performanceInsightsRetentionPeriod: 7,

        // Deletion Protection
        deletionProtection: true,
        skipFinalSnapshot: false,
        finalSnapshotIdentifier: `${namePrefix}-final-snapshot`,

        // Apply changes immediately in non-production
        applyImmediately: false,

        tags: {
          ...commonTags,
          Name: `${namePrefix}-postgres`,
          Backup: 'enabled',
        },
      },
      { ...resourceOpts, protect: true }
    )
  }
}
