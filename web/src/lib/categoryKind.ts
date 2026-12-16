import type { Kind } from '@/lib/quartz/kind';
import type { OpportunityCategory } from '../../../shared/types';

export const CATEGORY_KIND: Record<OpportunityCategory, Kind> = {
  grant: 'run',
  startup_credits: 'agent',
  hackathon: 'deploy',
  fellowship: 'key',
  bounty: 'model',
  dev_perks: 'agent',
  travel_grant: 'key',
};
