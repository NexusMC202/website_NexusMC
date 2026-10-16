import {legacyStaffDenied} from '../../../../db/rbac/legacyContainment';
// Privileged workflow stays closed until verified RBAC lifecycle/audit is implemented.
export async function GET(){return legacyStaffDenied();}
export async function PATCH(){return legacyStaffDenied();}
