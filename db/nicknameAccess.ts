import { hasNameEntitlement } from './nameStyles';

// Permission belongs to the immutable account ID, not the editable nickname.
export async function canChangeNickname(userId:string, isAdmin:unknown) {
  void isAdmin; // Legacy flag is presentation metadata, not an entitlement.
  return await hasNameEntitlement(userId, 'NICKNAME_CHANGE');
}
