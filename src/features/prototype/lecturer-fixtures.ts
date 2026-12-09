import { PROTOTYPE_FIXTURES, PROTOTYPE_SLUGS } from './fixtures';
import { createEmptyLecturerScenarioConfig } from './lecturer-config';
import type {
  PrototypeLecturerQuestionDetail,
  PrototypeLecturerScenarioConfig,
  PrototypeLecturerVocabDetail,
  PrototypeMaterial,
} from './types';

const scenarios = PROTOTYPE_FIXTURES.scenarios;

function materialDoc(paragraph: string): PrototypeMaterial {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: paragraph }],
      },
    ],
  };
}

function defaultQuestionDetails(
  scenarioSlug: string,
  extraPoints: Readonly<Record<string, readonly string[]>> = {},
): Readonly<Record<string, PrototypeLecturerQuestionDetail>> {
  const scenario = scenarios.find((item) => item.slug === scenarioSlug);
  if (!scenario) return {};
  const details: Record<string, PrototypeLecturerQuestionDetail> = {};
  for (const q of scenario.questions) {
    details[q.key] = {
      referenceAnswer: null,
      expectedPoints: extraPoints[q.key] ? [...extraPoints[q.key]] : [],
      audioStatus:
        scenarioSlug === PROTOTYPE_SLUGS.scenarios.reservationCall
          ? 'ready'
          : 'not_generated',
    };
  }
  return details;
}

function defaultVocabDetails(
  scenarioSlug: string,
): Readonly<Record<string, PrototypeLecturerVocabDetail>> {
  const scenario = scenarios.find((item) => item.slug === scenarioSlug);
  if (!scenario) return {};
  const details: Record<string, PrototypeLecturerVocabDetail> = {};
  for (const item of scenario.vocabReferences) {
    details[item.key] = {
      eligible: true,
      audioStatus: 'not_generated',
    };
  }
  return details;
}

export function createInitialLecturerScenarioConfigs(): Readonly<
  Record<string, PrototypeLecturerScenarioConfig>
> {
  return {
    [PROTOTYPE_SLUGS.scenarios.reservationCall]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'greet-politely',
          text: 'Answer the phone with a polite hospitality greeting.',
        },
        {
          key: 'confirm-booking',
          text: 'Confirm date, time, party size, and guest preferences.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: verify the student confirms party size (4 guests) and evening seating (19:00).',
      ),
      conversation: {
        initiator: 'ai',
        studentRole: 'Hotel Front Desk / Reservation Receptionist',
        guestProfile: {
          name: 'Alex Morgan (synthetic guest)',
          brief: 'Calling to book a dinner table for four at 19:00.',
          personality: ['Polite', 'Detail-oriented'],
          preferences: ['Window table if available'],
          requirements: ['Clarify vegetarian options'],
        },
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good afternoon, Harbour Hotel Dining, how may I help you?',
          },
          {
            speaker: 'guest',
            text: 'Hello, I would like to book a table for four at seven tonight.',
          },
        ],
        meaning:
          'Focus on polite telephone etiquette, confirming booking parameters, and answering dietary inquiries clearly.',
        rules: [
          {
            key: 'no-invented-menu',
            text: 'Answer strictly from configured synthetic scenario facts.',
          },
          {
            key: 'confirm-repeat',
            text: 'Repeat party size and reservation time before closing.',
          },
        ],
        simulationFacts: [
          {
            key: 'dinner-hours',
            description: 'Evening dining service window (synthetic)',
            value: '18:00 - 22:00',
          },
          {
            key: 'vegetarian-set',
            description: 'Vegetarian availability (synthetic)',
            value: 'Seasonal roasted vegetable risotto available',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: {
        'res-1': {
          referenceAnswer:
            'Certainly, let me check availability for four guests at 19:00 this evening.',
          expectedPoints: [
            'Acknowledge party size (4)',
            'Confirm time (19:00 / 7 PM)',
          ],
          audioStatus: 'ready',
        },
        'res-2': {
          referenceAnswer:
            'We can note a window table request depending on seating availability.',
          expectedPoints: ['Respond politely about window seating'],
          audioStatus: 'ready',
        },
        'res-3': {
          referenceAnswer:
            'Yes, we offer seasonal vegetarian dishes such as vegetable risotto.',
          expectedPoints: ['Confirm vegetarian menu availability'],
          audioStatus: 'ready',
        },
        'res-4': {
          referenceAnswer:
            'Yes, standard dinner reservations allow two hours at the table.',
          expectedPoints: ['Confirm seating duration clearly'],
          audioStatus: 'ready',
        },
        'res-5': {
          referenceAnswer:
            'Of course, could you spell your email address so I can send the confirmation?',
          expectedPoints: ['Offer confirmation and ask for contact details'],
          audioStatus: 'ready',
        },
      },
      vocabDetails: {},
    },
    [PROTOTYPE_SLUGS.scenarios.menuExplanation]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'pronounce-menu-terms',
          text: 'Pronounce key dish names and service phrases clearly.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: published Menu Talk scenario enabling Vocab Focus simulation.',
      ),
      conversation: {
        initiator: 'ai',
        studentRole: 'Restaurant Server',
        guestProfile: {
          name: 'Casey Patel (synthetic guest)',
          brief: 'Asking about daily specials and menu terminology.',
          personality: ['Curious'],
          preferences: ['Lighter starter options'],
          requirements: [],
        },
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Could you recommend an appetizer and explain the daily special?',
          },
        ],
        meaning:
          'Help guests understand dish descriptions with clear pronunciation.',
        rules: [
          {
            key: 'clear-articulation',
            text: 'Articulate menu vocabulary clearly without inventing dishes.',
          },
        ],
        simulationFacts: [
          {
            key: 'starter-special',
            description: 'Synthetic starter option',
            value: 'Garden herb soup',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: {},
      vocabDetails: defaultVocabDetails(
        PROTOTYPE_SLUGS.scenarios.menuExplanation,
      ),
    },
    [PROTOTYPE_SLUGS.scenarios.orderTaking]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'explain-special',
          text: 'Describe daily specials and ingredients in clear English.',
        },
        {
          key: 'confirm-order',
          text: 'Repeat the full order to avoid kitchen errors.',
        },
      ]),
      notes: materialDoc(
        'Synthetic lecturer notes: draft scenario for Menu Talk and order clarification.',
      ),
      conversation: {
        initiator: 'student',
        studentRole: 'Restaurant Order Taker',
        guestProfile: {
          name: 'Taylor Lee (synthetic guest)',
          brief: 'Ordering dinner by phone and asking about today’s special.',
          personality: ['Inquisitive'],
          preferences: ['Mild spice level'],
          requirements: ['Check cheese/dairy options'],
        },
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good evening, thank you for calling. Are you ready to order?',
          },
          {
            speaker: 'guest',
            text: 'Could you tell me about today’s special first?',
          },
        ],
        meaning:
          'Practice describing food items, checking dietary restrictions, and confirming orders.',
        rules: [
          {
            key: 'clarify-allergens',
            text: 'Confirm whether cheese or spice can be adjusted.',
          },
        ],
        simulationFacts: [
          {
            key: 'daily-special',
            description: 'Today’s synthetic special',
            value: 'Grilled herb chicken with seasonal greens',
          },
        ],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: defaultQuestionDetails(
        PROTOTYPE_SLUGS.scenarios.orderTaking,
        {
          'ord-1': ['Mention soup ingredients clearly'],
          'ord-2': ['Clarify spice level honestly'],
          'ord-3': ['Confirm kitchen modification option'],
          'ord-4': ['Give realistic preparation estimate'],
          'ord-5': ['Confirm side order addition and repeat'],
        },
      ),
      vocabDetails: defaultVocabDetails(PROTOTYPE_SLUGS.scenarios.orderTaking),
    },
    [PROTOTYPE_SLUGS.scenarios.roomService]: {
      ...createEmptyLecturerScenarioConfig([
        {
          key: 'verify-room',
          text: 'Verify guest room number and delivery window politely.',
        },
      ]),
      notes: null,
      conversation: {
        initiator: 'ai',
        studentRole: 'Room Service Attendant',
        guestProfile: {
          name: 'Jordan Kim (synthetic guest)',
          brief: 'Disabled scenario example for room service requests.',
          personality: [],
          preferences: [],
          requirements: [],
        },
        referenceDialogues: [],
        meaning: null,
        rules: [],
        simulationFacts: [],
        inactivityLimitMs: null,
        maxDurationMs: null,
      },
      questionDetails: defaultQuestionDetails(
        PROTOTYPE_SLUGS.scenarios.roomService,
      ),
      vocabDetails: defaultVocabDetails(PROTOTYPE_SLUGS.scenarios.roomService),
    },
  };
}
