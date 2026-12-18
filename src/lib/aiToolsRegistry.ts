export type RegistryResourceType = "Git repository" | "Database" | "Hosting" | "Other";
export type RegistryUsageSource = "manual" | "api-verified";

export interface AiToolRecord {
  id: string;
  provider: string;
  plan: string;
  accountIdentifier: string;
  billingAmount: number | null;
  billingCycle: string;
  usageLimit: number | null;
  consumedAmount: number | null;
  remainingAmount: number | null;
  resetType: string;
  resetDate: string | null;
  resetTime: string;
  timezone: string;
  renewalDate: string | null;
  notes: string;
  customFields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface AiUsageRecord {
  id: string;
  aiToolId: string;
  measuredAt: string;
  consumedAmount: number;
  limitAmount: number | null;
  remainingAmount: number | null;
  source: RegistryUsageSource;
  notes: string;
  createdAt: string;
}

export interface AiResetSchedule {
  id: string;
  aiToolId: string;
  resetType: string;
  resetDate: string;
  resetTime: string;
  timezone: string;
  enabled: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DevProject {
  id: string;
  name: string;
  description: string;
  status: string;
  projectUrl: string;
  notes: string;
  customFields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface DevResource {
  id: string;
  resourceType: RegistryResourceType;
  provider: string;
  projectName: string;
  account: string;
  projectId: string;
  repositoryOwner: string;
  branch: string;
  repositoryUrl: string;
  databaseName: string;
  region: string;
  deploymentUrl: string;
  environment: string;
  connectionStatus: string;
  notes: string;
  customFields: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectResourceLink {
  projectId: string;
  resourceId: string;
  relationship: string;
}

export interface ProjectAiToolLink {
  projectId: string;
  aiToolId: string;
}

export interface AiToolsRegistryData {
  aiTools: AiToolRecord[];
  usage: AiUsageRecord[];
  resetSchedules: AiResetSchedule[];
  projects: DevProject[];
  resources: DevResource[];
  projectResourceLinks: ProjectResourceLink[];
  projectAiToolLinks: ProjectAiToolLink[];
}

export function emptyAiToolsRegistry(): AiToolsRegistryData {
  return {
    aiTools: [],
    usage: [],
    resetSchedules: [],
    projects: [],
    resources: [],
    projectResourceLinks: [],
    projectAiToolLinks: [],
  };
}
