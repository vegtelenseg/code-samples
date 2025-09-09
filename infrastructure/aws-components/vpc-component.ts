// VPC component with multi-AZ networking setup

import * as aws from '@pulumi/aws'
import * as pulumi from '@pulumi/pulumi'

export interface VpcComponentArgs {
  vpcCidr?: string
  namePrefix: string
  environment: string
  additionalTags?: Record<string, string>
}

export class VpcComponent extends pulumi.ComponentResource {
  public readonly vpc: aws.ec2.Vpc
  public readonly internetGateway: aws.ec2.InternetGateway
  public readonly publicSubnets: aws.ec2.Subnet[]
  public readonly privateSubnets: aws.ec2.Subnet[]
  public readonly databaseSubnets: aws.ec2.Subnet[]
  public readonly natGateways: aws.ec2.NatGateway[]

  private readonly namePrefix: string
  private readonly commonTags: Record<string, string>

  constructor(name: string, args: VpcComponentArgs, opts?: pulumi.ComponentResourceOptions) {
    super('school-mgmt:aws:VpcComponent', name, args, opts)

    const resourceOpts = { parent: this }
    const azs = ['af-south-1a', 'af-south-1b'] // High availability

    // Use provided values or sensible defaults
    const vpcCidr = args.vpcCidr || '10.0.0.0/16'
    this.namePrefix = args.namePrefix
    this.commonTags = {
      Project: 'school-management',
      Environment: args.environment,
      ...args.additionalTags
    }

    // Create VPC
    this.vpc = new aws.ec2.Vpc(
      `${this.namePrefix}-vpc`,
      {
        cidrBlock: vpcCidr,
        enableDnsHostnames: true,
        enableDnsSupport: true,
        tags: {
          ...this.commonTags,
          Name: `${this.namePrefix}-vpc`,
        },
      },
      resourceOpts
    )

    // Internet Gateway for public internet access
    this.internetGateway = new aws.ec2.InternetGateway(
      `${this.namePrefix}-igw`,
      {
        vpcId: this.vpc.id,
        tags: {
          ...this.commonTags,
          Name: `${this.namePrefix}-igw`,
        },
      },
      resourceOpts
    )

    // Calculate subnet CIDRs - separate tiers for security
    const publicSubnetCidrs = azs.map((_, i) => `10.0.${i}.0/24`)        // Public: ALB
    const privateSubnetCidrs = azs.map((_, i) => `10.0.${i + 10}.0/24`)  // Private: ECS
    const databaseSubnetCidrs = azs.map((_, i) => `10.0.${i + 20}.0/24`) // Database: RDS

    // Public Subnets - for load balancer
    this.publicSubnets = azs.map(
      (az, i) =>
        new aws.ec2.Subnet(
          `${this.namePrefix}-public-${i + 1}`,
          {
            vpcId: this.vpc.id,
            cidrBlock: publicSubnetCidrs[i],
            availabilityZone: az,
            mapPublicIpOnLaunch: true,
            tags: {
              ...this.commonTags,
              Name: `${this.namePrefix}-public-${az.slice(-1)}`,
              Tier: 'public',
            },
          },
          resourceOpts
        )
    )

    // Private Subnets - for ECS containers
    this.privateSubnets = azs.map(
      (az, i) =>
        new aws.ec2.Subnet(
          `${this.namePrefix}-private-${i + 1}`,
          {
            vpcId: this.vpc.id,
            cidrBlock: privateSubnetCidrs[i],
            availabilityZone: az,
            tags: {
              ...this.commonTags,
              Name: `${this.namePrefix}-private-${az.slice(-1)}`,
              Tier: 'private',
            },
          },
          resourceOpts
        )
    )

    // Database Subnets - isolated for RDS
    this.databaseSubnets = azs.map(
      (az, i) =>
        new aws.ec2.Subnet(
          `${this.namePrefix}-db-${i + 1}`,
          {
            vpcId: this.vpc.id,
            cidrBlock: databaseSubnetCidrs[i],
            availabilityZone: az,
            tags: {
              ...this.commonTags,
              Name: `${this.namePrefix}-db-${az.slice(-1)}`,
              Tier: 'database',
            },
          },
          resourceOpts
        )
    )

    // NAT Gateways for private subnet internet access
    this.natGateways = this.publicSubnets.map((subnet, i) => {
      const eip = new aws.ec2.Eip(
        `${this.namePrefix}-nat-eip-${i + 1}`,
        {
          domain: 'vpc',
          tags: {
            ...this.commonTags,
            Name: `${this.namePrefix}-nat-eip-${i + 1}`,
          },
        },
        resourceOpts
      )

      return new aws.ec2.NatGateway(
        `${this.namePrefix}-nat-${i + 1}`,
        {
          allocationId: eip.id,
          subnetId: subnet.id,
          tags: {
            ...this.commonTags,
            Name: `${this.namePrefix}-nat-${i + 1}`,
          },
        },
        { ...resourceOpts, dependsOn: [this.internetGateway] }
      )
    })

    // Route Tables and Routes
    this.setupRouting()

    // VPC Flow Logs for monitoring
    this.setupFlowLogs()
  }

  private setupRouting() {
    const resourceOpts = { parent: this }

    // Public Route Table - routes to internet gateway
    const publicRouteTable = new aws.ec2.RouteTable(
      `${this.namePrefix}-public-rt`,
      {
        vpcId: this.vpc.id,
        tags: {
          ...this.commonTags,
          Name: `${this.namePrefix}-public-rt`,
        },
      },
      resourceOpts
    )

    new aws.ec2.Route(
      `${this.namePrefix}-public-route`,
      {
        routeTableId: publicRouteTable.id,
        destinationCidrBlock: '0.0.0.0/0',
        gatewayId: this.internetGateway.id,
      },
      resourceOpts
    )

    // Associate public subnets with public route table
    this.publicSubnets.forEach((subnet, i) => {
      new aws.ec2.RouteTableAssociation(
        `${this.namePrefix}-public-rta-${i + 1}`,
        {
          subnetId: subnet.id,
          routeTableId: publicRouteTable.id,
        },
        resourceOpts
      )
    })

    // Private Route Tables - one per AZ, routes to respective NAT gateway
    this.privateSubnets.forEach((subnet, i) => {
      const privateRouteTable = new aws.ec2.RouteTable(
        `${this.namePrefix}-private-rt-${i + 1}`,
        {
          vpcId: this.vpc.id,
          tags: {
            ...this.commonTags,
            Name: `${this.namePrefix}-private-rt-${i + 1}`,
          },
        },
        resourceOpts
      )

      new aws.ec2.Route(
        `${this.namePrefix}-private-route-${i + 1}`,
        {
          routeTableId: privateRouteTable.id,
          destinationCidrBlock: '0.0.0.0/0',
          natGatewayId: this.natGateways[i].id,
        },
        resourceOpts
      )

      new aws.ec2.RouteTableAssociation(
        `${this.namePrefix}-private-rta-${i + 1}`,
        {
          subnetId: subnet.id,
          routeTableId: privateRouteTable.id,
        },
        resourceOpts
      )
    })
  }

  private setupFlowLogs() {
    // IAM role for VPC Flow Logs
    const flowLogRole = new aws.iam.Role(
      `${this.namePrefix}-flow-log-role`,
      {
        assumeRolePolicy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Action: 'sts:AssumeRole',
              Effect: 'Allow',
              Principal: { Service: 'vpc-flow-logs.amazonaws.com' },
            },
          ],
        }),
      },
      { parent: this }
    )

    new aws.iam.RolePolicyAttachment(
      `${this.namePrefix}-flow-log-policy`,
      {
        role: flowLogRole.name,
        policyArn: 'arn:aws:iam::aws:policy/service-role/VPCFlowLogsDeliveryRolePolicy',
      },
      { parent: this }
    )

    // CloudWatch Log Group for flow logs
    const flowLogGroup = new aws.cloudwatch.LogGroup(
      `${this.namePrefix}-vpc-flow-log`,
      {
        retentionInDays: 14,
        tags: this.commonTags,
      },
      { parent: this }
    )

    // VPC Flow Log
    new aws.ec2.FlowLog(
      `${this.namePrefix}-vpc-flow-log`,
      {
        iamRoleArn: flowLogRole.arn,
        logDestination: flowLogGroup.arn,
        resourceId: this.vpc.id,
        resourceType: 'VPC',
        trafficType: 'ALL',
        tags: this.commonTags,
      },
      { parent: this }
    )
  }
}
