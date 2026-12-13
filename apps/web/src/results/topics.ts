// Headings for rule topics. Presentation only: each rule's topic comes from its handler in the API.
import type { RuleTopic } from '@massing/contracts';

export const TOPIC_TITLES: Record<RuleTopic, string> = {
  use: 'What may be built',
  'floor-area': 'How much floor area',
  height: 'How tall',
  'open-space': 'Open ground and green area',
  setbacks: 'Setbacks and fire access',
  access: 'Road access',
  parking: 'Parking',
  'fire-safety': 'Fire escape',
  'building-class': 'Low-rise or high-rise',
};
export const TOPIC_ORDER = Object.keys(TOPIC_TITLES) as RuleTopic[];
