import { suggestedPlan, type Task } from './tasks.ts';

type Field = 'creators' | 'commands' | 'roles' | 'embeds' | 'accounts' | 'analytics' | 'ai';
export type Answers = Partial<Record<Field, number>>;

interface Question {
  field: Field;
  title: string;
  hint: string;
  options: { label: string; value: number }[];
}

// Each range stays within one plan's limits. Its upper bound is enough to price it.
function counts(...limits: number[]) {
  return limits.map((value, index) => {
    const start = index === 0 ? 0 : limits[index - 1] + 1;
    return { value, label: start === value ? String(value) : `${start}–${value}` };
  });
}

export const aiChoice = { basic: 0, emotes: 1, personality: 2, highest: 3 } as const;

const questions: Question[] = [
  {
    field: 'creators', title: 'How many creators will you track per platform?',
    hint: 'Use the highest count on Twitch, YouTube or Kick.',
    options: counts(0, 1, 2, 3, 4, 5),
  },
  {
    field: 'commands', title: 'How many custom commands do you need?',
    hint: 'Count the commands you want to keep active, excluding paused ones.',
    options: counts(0, 1, 5, 10, 25),
  },
  {
    field: 'roles', title: 'How many role messages should be active?',
    hint: 'One message can offer several roles. You can switch the active message for free.',
    options: counts(0, 1, 2, 5, 10),
  },
  {
    field: 'embeds', title: 'How many custom embeds should be active?',
    hint: 'Count active messages from Message builder, excluding drafts.',
    options: counts(0, 5, 10, 25, 50, 100),
  },
  {
    field: 'accounts', title: 'How many X accounts will you follow?',
    hint: 'Choose 0 to skip X post alerts in Discord.',
    options: counts(0, 1, 2, 3),
  },
  {
    field: 'analytics', title: 'Do you need analytics, recaps or server branding?',
    hint: 'Choose yes if you want any of these features.',
    options: [{ value: 0, label: 'No' }, { value: 1, label: 'Yes' }],
  },
  {
    field: 'ai', title: 'What do you want from AI?',
    hint: 'Every plan includes AI chat and image generation within usage limits.',
    options: [
      { value: aiChoice.basic, label: 'AI chat and images' },
      { value: aiChoice.emotes, label: 'Create custom server emotes' },
      { value: aiChoice.personality, label: 'Memory, personalities and ambient replies' },
      { value: aiChoice.highest, label: 'All AI features with the highest limits' },
    ],
  },
];

const taskFields: Partial<Record<Task, Field>> = {
  twitch: 'creators', youtube: 'creators', kick: 'creators', 'custom-commands': 'commands',
  'reaction-roles': 'roles', embeds: 'embeds', 'x-alerts': 'accounts',
  analytics: 'analytics', 'server-branding': 'analytics', ai: 'ai',
};

export function planQuestions(task?: Task, capacity = 0) {
  const field = task && taskFields[task];
  const first = questions.find(q => q.field === field);
  if (!first) return { steps: questions, initial: {} as Answers };
  const initial: Answers = { [first.field]: first.field === 'ai' ? aiChoice.personality : capacity || 1 };
  return { steps: [first, ...questions.filter(q => q !== first)], initial };
}

export function planFor({ creators = 0, commands = 0, roles = 0, embeds = 0, accounts = 0, analytics, ai }: Answers) {
  if (ai === aiChoice.highest) return 'max';
  const tier = suggestedPlan(creators, commands, accounts, !!analytics, ai === aiChoice.personality, roles, embeds);
  return tier === 'free' && ai === aiChoice.emotes ? 'plus' : tier;
}
