# AWS Infrastructure

Pulumi code for deploying the school management system. Pretty standard setup.

## What's Here

Standard 3-tier setup: CDN in front, load balancer, containerized app, PostgreSQL database. S3 for file storage and static hosting.

## What's Included

### VPC Component (`vpc-component.ts`)
- Multi-AZ networking across 2 availability zones
- Public subnets for load balancer
- Private subnets for ECS containers
- Database subnets isolated for RDS
- NAT gateways for private subnet internet access
- VPC Flow Logs for monitoring

### ECS Component (`ecs-component.ts`)
- Fargate containers (no EC2 to manage)
- Auto-scales 1-10 tasks based on CPU/memory
- Application Load Balancer with health checks
- Rolling deployments with circuit breaker protection

### RDS Component (`rds-component.ts`)
- PostgreSQL 15 with multi-AZ for high availability
- Encrypted storage with automated backups
- Secrets Manager for credential management
- Performance Insights enabled
- Security groups restrict access to VPC only

### Storage & CDN (`index.ts`)
- S3 buckets for application storage and frontend hosting
- CloudFront CDN with backend/frontend routing
- ECR repository with lifecycle policies

## Config

Resource sizing:
```typescript
const ECS_CPU = 512      // 0.5 vCPU
const ECS_MEMORY = 1024  // 1GB RAM
```

Security groups set up properly - ALB can hit the internet, only ALB can hit the app containers.

Logs go to CloudWatch, container insights enabled for monitoring.

## Deployment

Uses Pulumi with TypeScript. VPC has public/private subnets across 2 AZs. ECS cluster runs on Fargate.

Rolling deployments with circuit breaker protection - gradually replaces old tasks with new ones, auto-rolls back on failure.

## Performance

Handles the load fine. Auto-scales based on CPU/memory. Response times are good, uptime is solid.

## Files

- `index.ts` - Main Pulumi program that orchestrates everything
- `vpc-component.ts` - VPC and networking setup (subnets, NAT gateways, routing)
- `ecs-component.ts` - ECS cluster and service definitions
- `rds-component.ts` - Database configuration with security and backups
- CloudFront CDN setup is in index.ts
