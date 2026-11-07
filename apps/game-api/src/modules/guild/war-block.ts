/**
 * What stops a guild declaring any war, zone or siege: only a leader may, one war at a time, so
 * many a day, and the guild must be big and famous enough and able to pay.
 */
export function guildWarBlock(config: any, state: any, gold: number): string | null {
  const { member, guild, usedToday, openWar } = state;
  const rules = config.guilds;
  if (!member) return 'Cần ở trong một bang hội';
  if (member.role !== 'LEADER') return 'Chỉ bang chủ mới được tuyên chiến';
  if (openWar) return 'Bang đang có một chiến sự khác';
  if (usedToday >= rules.declarations_per_day) return 'Hôm nay bang đã tuyên chiến rồi';
  if (guild.members.length < rules.min_members) return `Bang cần ít nhất ${rules.min_members} thành viên`;
  const glory = guild.members.reduce((sum, row) => sum + row.player.glory, 0);
  if (glory < rules.min_glory) return `Bang cần ${rules.min_glory} vinh quang`;
  if (guild.treasury < gold) return `Ngân khố cần ${gold} vàng`;
  return null;
}
