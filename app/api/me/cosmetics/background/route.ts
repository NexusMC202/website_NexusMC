import {selectProfileCosmetic} from '../../../../../db/profileCosmeticWrite';
export async function PATCH(request:Request){return selectProfileCosmetic(request,'background');}
