import data from '../../../shared/acl.json';

export const ROLES = data.roles;
export const CAPABILITIES = data.capabilities;
export const CAPABILITY_GROUPS = [...new Set(data.capabilities.map((capability) => capability.group))];

export function has(session, capability) {
  return Boolean(session?.capabilities?.includes(capability));
}

export function roleLabel(roleId) {
  return ROLES.find((role) => role.id === roleId)?.name || roleId;
}

export function capabilityLabel(capabilityId) {
  return CAPABILITIES.find((capability) => capability.id === capabilityId)?.name || capabilityId;
}

export function defaultSession() {
  return {
    authenticated: false,
    userId: null,
    username: 'fan',
    displayName: 'Fan',
    roleId: 'fan',
    roleName: 'Fan',
    capabilities: [...(data.defaults.fan || [])],
    mustChangePassword: false,
  };
}

export function allCapabilityIds() {
  return CAPABILITIES.map((capability) => capability.id);
}
