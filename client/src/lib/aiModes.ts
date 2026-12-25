import {
  BookOpen,
  Code2,
  ListTodo,
  PenTool,
  Sparkles,
  Wand2,
  type LucideIcon,
} from 'lucide-react';
import type { AiMode } from '../types';

export interface AiModeMeta {
  id: AiMode;
  label: string;
  shortLabel: string;
  tagline: string;
  icon: LucideIcon;
  accent: string;
  badgeClass: string;
  samplePrompts: string[];
}

export const AI_MODES: AiModeMeta[] = [
  {
    id: 'general',
    label: 'General Intelligence',
    shortLabel: 'General',
    tagline: 'Deep answers, clear explanations & follow-ups',
    icon: Sparkles,
    accent: 'text-sky-300',
    badgeClass: 'bg-sky-500/12 border-sky-400/28 text-sky-200',
    samplePrompts: [
      'Explain quantum entanglement simply with an everyday analogy',
      'Compare renewable energy sources in a crisp table',
    ],
  },
  {
    id: 'education',
    label: 'Education Assistant',
    shortLabel: 'Education',
    tagline: 'Exam notes, math steps, quizzes & study plans',
    icon: BookOpen,
    accent: 'text-emerald-300',
    badgeClass: 'bg-emerald-500/12 border-emerald-400/28 text-emerald-200',
    samplePrompts: [
      'Solve the quadratic equation 2x^2 - 7x + 3 = 0 step by step in LaTeX',
      'Create a 5-question quiz on operating system scheduling',
    ],
  },
  {
    id: 'coding',
    label: 'Coding Assistant',
    shortLabel: 'Coding',
    tagline: 'Build, debug & explain full-stack code',
    icon: Code2,
    accent: 'text-cyan-300',
    badgeClass: 'bg-cyan-500/12 border-cyan-400/28 text-cyan-200',
    samplePrompts: [
      'Write a clean TypeScript debounce hook with generic types',
      'Explain async/await and event loop pitfalls with an example',
    ],
  },
  {
    id: 'writing',
    label: 'Writing Assistant',
    shortLabel: 'Writing',
    tagline: 'Emails, resumes, reports & polished prose',
    icon: PenTool,
    accent: 'text-indigo-300',
    badgeClass: 'bg-indigo-500/12 border-indigo-400/28 text-indigo-200',
    samplePrompts: [
      'Draft a concise, confident follow-up email after a tech interview',
      'Polish a resume summary for a full-stack developer role',
    ],
  },
  {
    id: 'creative',
    label: 'Creative Studio',
    shortLabel: 'Creative',
    tagline: 'Ideas, stories, branding & image prompts',
    icon: Wand2,
    accent: 'text-violet-300',
    badgeClass: 'bg-violet-500/12 border-violet-400/28 text-violet-200',
    samplePrompts: [
      'Brainstorm 5 AI SaaS startup concepts with unique moats',
      'Write a cinematic image prompt for a futuristic glass workstation',
    ],
  },
  {
    id: 'productivity',
    label: 'Productivity',
    shortLabel: 'Productivity',
    tagline: 'Tasks, IST reminders & daily schedules',
    icon: ListTodo,
    accent: 'text-amber-300',
    badgeClass: 'bg-amber-500/12 border-amber-400/28 text-amber-200',
    samplePrompts: [
      'Summarize my pending tasks and build a focused schedule for today',
      'Add a high priority task to finalize project presentation',
    ],
  },
];

export function getAiModeMeta(mode: AiMode): AiModeMeta {
  return AI_MODES.find((m) => m.id === mode) || AI_MODES[0];
}
