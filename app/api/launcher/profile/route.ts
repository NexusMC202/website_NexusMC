import { authenticatedLauncherUser, ensureAuthTables, accountResponse } from "../../../../db/auth";

export async function GET(request: Request) {
  const gate = await guardAuthRequest(request, "token");
  if (gate instanceof Response) return gate;
  request = gate;
  await ensureAuthTables();
  const user = await authenticatedLauncherUser(request);
  if (!user) return accountResponse({ error: "Сессия лаунчера недействительна." }, { status: 401 });
  return accountResponse({
    user: {
      id: user.id,
      profileCompleted: Boolean(user.minecraft_nick),
      username: user.username,
      displayName: user.display_name,
      avatar: user.avatar,
      tester: Number(user.tester) === 1,
      email: user.email,
      minecraftNick: user.minecraft_nick,
      skinUrl: user.skin_key ? "/api/launcher/profile/skin" : null,
      skinModel: user.skin_model ?? "default",
      isAdmin: Number(user.is_admin ?? 0) === 1,
    },
  });
}
import { guardAuthRequest } from "../../../../db/authRateLimit";
