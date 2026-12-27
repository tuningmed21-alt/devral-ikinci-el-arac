const PREVIEW_BOT = /facebookexternalhit|facebot|whatsapp|twitterbot|telegrambot|slackbot|discordbot/i;

/** Link önizleme botları daveti gerçek kullanıcı gibi "açıldı" yapamaz. */
export function isInvitePreviewBot(agent: string | null | undefined): boolean {
  return PREVIEW_BOT.test(agent ?? '');
}
