import type { WordPressIdentity } from './wordpress';

const stageRolesByWordPressRole: Record<string, string> = {
  dev_approver_1: 'lead',
  dev_approver_2: 'qa',
  dev_approver_3: 'security',
  dev_approver_4: 'release',
  lead: 'lead',
  qa: 'qa',
  security: 'security',
  release: 'release',
};

const stageRolesByCapability: Record<string, string> = {
  approve_dev_stage_1: 'lead',
  approve_dev_stage_2: 'qa',
  approve_dev_stage_3: 'security',
  approve_dev_stage_4: 'release',
};

const contentEditCapabilities = [
  'edit_posts',
  'edit_pages',
  'edit_services',
  'edit_values',
  'edit_promos',
];

const contentPublishCapabilities = [
  'publish_posts',
  'publish_pages',
  'publish_services',
  'publish_values',
  'publish_promos',
  'approve_content_merge',
];

export function portalRolesFromWordPress(identity: WordPressIdentity): string[] {
  const roles = new Set<string>();
  const isAdministrator = identity.roles.includes('administrator');

  if (isAdministrator) {
    roles.add('admin');
    roles.add('lead');
    roles.add('qa');
    roles.add('security');
    roles.add('release');
  }
  for (const role of identity.roles) {
    const mappedRole = stageRolesByWordPressRole[role];
    if (mappedRole) roles.add(mappedRole);
  }
  for (const [capability, mappedRole] of Object.entries(stageRolesByCapability)) {
    if (identity.capabilities[capability]) roles.add(mappedRole);
  }
  if (identity.roles.includes('systems_developer')) roles.add('developer');
  if (contentEditCapabilities.some((capability) => identity.capabilities[capability])) {
    roles.add('content_author');
  }
  if (contentPublishCapabilities.some((capability) => identity.capabilities[capability])) {
    roles.add('content_reviewer');
  }
  return [...roles];
}

export function primaryPortalRole(roles: string[]): string {
  const preferred = [
    'admin',
    'lead',
    'qa',
    'security',
    'release',
    'developer',
    'content_reviewer',
    'content_author',
  ];
  return preferred.find((role) => roles.includes(role)) ?? 'wordpress';
}

export function hasPortalRole(
  user: { portalRoles: string[] } | null | undefined,
  role: string,
): boolean {
  return !!user?.portalRoles.includes(role);
}

export function canReviewContent(user: { portalRoles: string[] } | null | undefined): boolean {
  return hasPortalRole(user, 'content_reviewer');
}

export function canViewContent(user: { portalRoles: string[] } | null | undefined): boolean {
  return canReviewContent(user) || hasPortalRole(user, 'content_author');
}
