import type { ChatDriver, ChatRoom, Message } from './types';

// The invented chat of the demo (see demo.ts): a few drivers, two groups, and someone who answers.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const ANSWER_AFTER_MS = 4000;

const people: ChatDriver[] = (
  [
    ['Ганзориг', 'bongo'], ['Мөнхбат', 'amjirgaa'], ['Тэмүүлэн', 'porter'], ['Энхтуяа', 'porter'], ['Дорж', 'bongo'],
    ['Баясгалан', 'kran'], ['Отгонбаяр', 'tonn5'], ['Сүхээ', 'mayati'],
  ] as [string, string][]
).map(([name, vehicle_type], i) => ({ id: `demo-${i}`, name, vehicle_type }));

const sounds = new Map<string, string>();
export const demoSound = (path: string): string | number => sounds.get(path) ?? require('../../assets/sounds/demo-horn.m4a');
export const demoUpload = (path: string, uri: string) => sounds.set(path, uri);

let lastId = 0;
function say(from: number, minutes: number, body: string, more: Partial<Message> = {}, reactions: [number, string][] = []): Message {
  return {
    id: ++lastId, driver_id: people[from].id, author_name: people[from].name, body, created_at: ago(minutes), group_id: null,
    audio_path: null, audio_seconds: null, audio_levels: null,
    message_reactions: reactions.map(([i, emoji]) => ({ driver_id: people[i].id, emoji })), ...more,
  };
}
const honk = { audio_path: 'demo/horn.m4a', audio_seconds: 2, audio_levels: [8, 60, 88, 92, 86, 90, 30, 6, 10, 70, 94, 90, 96, 92, 95, 90, 93, 88, 91, 80, 62, 40, 20, 8] };

const messages: Message[] = [
  say(3, 180, 'Сайн байцгаана уу'),
  say(6, 176, '👋'),
  say(0, 25, 'Нарны замд түгжрэлтэй байна, Энхтайваны гүүрээр яваарай.', {}, [[2, '🙏'], [4, '🙏'], [5, '👍']]),
  say(0, 24, '', honk, [[3, '😂'], [7, '😂']]),
  say(2, 6, 'Яармаг руу хоёр машин хэрэгтэй хүн залгалаа. Сул хүн байна уу?'),
  say(4, 4, 'Би очъё, 15 минутын дараа', {}, [[2, '🔥']]),
  say(2, 50, 'Маргааш 9 цагт Яармагийн агуулах дээр уулзъя', { group_id: 1 }, [[3, '👍']]),
  say(3, 48, 'За ойлголоо', { group_id: 1 }),
  say(5, 300, 'Дархан орох зам цэвэрхэн байна', { group_id: 2 }, [[7, '👍']]),
];
const groups = [
  { id: 1, name: 'Яармагийн баг', emoji: '🚚', owner_id: 'demo-2' as string | null, members: ['demo-2', 'demo-3', 'demo-4'] },
  { id: 2, name: 'Дархан чиглэл', emoji: '🛣️', owner_id: 'demo-5' as string | null, members: ['demo-5', 'demo-6', 'demo-7'] },
];

type Me = { id: string; name: string; vehicle_type: string };
type Args = Record<string, any>;

const newest = (group: number | null) => Math.max(0, ...messages.filter((m) => m.group_id === group).map((m) => m.id)) || null;
let joined = false; // the driver is put into both groups on the first look

export function demoChat(me: Me): Record<string, (args: Args) => unknown> {
  if (!joined) groups.forEach((g) => g.members.push(me.id));
  joined = true;
  const own = () => groups.filter((g) => g.members.includes(me.id));
  return {
    chat_drivers: () => [...people, me].sort((a, b) => a.name.localeCompare(b.name)),
    chat_rooms: (): ChatRoom[] => [
      { id: null, name: null, emoji: null, owner_id: null, members: null, last_message: newest(null) },
      ...own().map((g) => ({ ...g, members: [...g.members], last_message: newest(g.id) })),
    ],
    create_group: (a) => {
      const id = groups.length + 1;
      groups.push({ id, name: a.p_name, emoji: a.p_emoji, owner_id: me.id, members: [me.id, ...a.p_members] });
      return id;
    },
    add_to_group: (a) => {
      const group = groups.find((g) => g.id === a.p_group)!;
      group.members = [...new Set([...group.members, ...a.p_members])];
    },
    leave_group: (a) => {
      const group = groups.find((g) => g.id === a.p_group)!;
      group.members = group.members.filter((m) => m !== (a.p_driver ?? me.id));
    },
  };
}

/** Requests to the chat's tables. `query` holds the filters, such as group_id=eq.1. */
export function demoChatTable(name: string, me: Me, method: string, query: URLSearchParams, body: Args | null): unknown {
  if (name === 'message_reactions') {
    const on = messages.find((m) => m.id === Number(body?.message_id ?? query.get('message_id')?.slice(3)))!;
    const emoji = body?.emoji ?? query.get('emoji')?.slice(3);
    on.message_reactions = on.message_reactions.filter((r) => r.driver_id !== me.id || r.emoji !== emoji);
    if (method === 'POST') on.message_reactions.push({ driver_id: me.id, emoji });
    return [];
  }
  if (method === 'POST') {
    const sent: Message = {
      id: ++lastId, driver_id: me.id, author_name: me.name, body: body!.body, created_at: new Date().toISOString(), group_id: body!.group_id ?? null,
      audio_path: body!.audio_path ?? null, audio_seconds: body!.audio_seconds ?? null, audio_levels: body!.audio_levels ?? null, message_reactions: [],
    };
    messages.push(sent);
    const friend = groups.find((g) => g.id === sent.group_id)?.members.find((m) => m !== me.id) ?? (sent.group_id ? null : 'demo-0');
    if (friend) setTimeout(() => sent.message_reactions.push({ driver_id: friend, emoji: '👍' }), ANSWER_AFTER_MS);
    return [{ ...sent }];
  }
  const filter = query.get('group_id');
  const group = filter?.startsWith('eq.') ? Number(filter.slice(3)) : null;
  return messages.filter((m) => m.group_id === group).map((m) => ({ ...m, message_reactions: [...m.message_reactions] })).reverse();
}
