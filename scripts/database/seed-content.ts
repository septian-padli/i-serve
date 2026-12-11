import type {
  Fact,
  Material,
  RichTextNode,
  SimulationEvent,
} from '../../src/contracts/dto';

/**
 * Development content fixtures for the local seed.
 *
 * Structure mirrors the physical learning-content hierarchy so that the seed
 * exercises the real database contracts instead of placeholder rows:
 *
 *   Unit (identity) -> sealed, published Unit version (rich text + objectives)
 *     Scenario (identity) -> sealed, published Scenario version (public context + facts)
 *       Conversation configuration   -> sealed + published (playable end-to-end)
 *       Vocab Focus configuration    -> unsealed draft (reference pools only)
 *       AI Activity configuration    -> unsealed draft (question bank without audio)
 *
 * Why this shape:
 * - A Unit is only visible to Students when a published Unit version exists and
 *   at least one Scenario has an enabled, published activity. Seeding only a
 *   draft (the previous seeder) produced an empty catalog.
 * - `scenario_versions.context` separates the public student-facing context
 *   (`publicContext`) from authored simulation facts, so the catalog can redact
 *   private values while the Conversation runtime reads the facts.
 * - Conversation configurations carry a guest persona, grounded reference
 *   dialogue, simulation facts, event outcomes and objective rules. They are a
 *   grounding script, not a rigid conversation script.
 * - AI Activity publication requires five eligible questions *with reviewed
 *   TTS audio* (database trigger). Mock TTS bytes live in the dev server's
 *   in-memory store, so a seeded "ready" asset would be unplayable after any
 *   restart. This fixture therefore seeds an honest unsealed draft: the
 *   question bank is real, and a Lecturer generates audio through the UI to
 *   satisfy the publication gate.
 * - Vocab Focus keeps every academic parameter NULL because `O-01`/`O-02`
 *   (approved item counts, thresholds, attempt limits) and `O-05` (retry/
 *   scoring policy) are still open. Because DATABASE.md §03 blocks publication
 *   while those policies are missing, the authored reference pools are seeded
 *   as drafts: a Lecturer publishes them only after approval. NULL never means
 *   "unlimited" or "invented".
 *
 * Every unit title keeps the `[SYNTHETIC]` marker required by
 * `assertConversationCreationAllowed`: until `O-03`/`O-07` approvals exist, the
 * session gate admits only explicitly labeled development fixtures. Removing
 * the marker silently blocks every student session started from seeded content.
 * The scenario, dialogue, menu and vocabulary text is illustrative development
 * material, not researcher-approved academic content.
 */

const text = (value: string): RichTextNode => ({ type: 'text', text: value });

const paragraph = (value: string): RichTextNode => ({
  type: 'paragraph',
  content: [text(value)],
});

const heading = (level: 2 | 3, value: string): RichTextNode => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});

const bulletList = (items: readonly string[]): RichTextNode => ({
  type: 'bulletList',
  content: items.map((item) => ({
    type: 'listItem',
    content: [paragraph(item)],
  })),
});

const orderedList = (items: readonly string[]): RichTextNode => ({
  type: 'orderedList',
  content: items.map((item) => ({
    type: 'listItem',
    content: [paragraph(item)],
  })),
});

const blockquote = (value: string): RichTextNode => ({
  type: 'blockquote',
  content: [paragraph(value)],
});

const table = (
  header: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): RichTextNode => ({
  type: 'table',
  content: [
    {
      type: 'tableRow',
      content: header.map((cell) => ({
        type: 'tableHeader',
        content: [paragraph(cell)],
      })),
    },
    ...rows.map((row) => ({
      type: 'tableRow' as const,
      content: row.map((cell) => ({
        type: 'tableCell' as const,
        content: [paragraph(cell)],
      })),
    })),
  ],
});

const materialDoc = (content: RichTextNode[]): Material => ({
  type: 'doc',
  content,
});

export interface SeedObjective {
  key: string;
  text: string;
}

export type SeedFact = Fact;

export interface SeedDialogueLine {
  speaker: 'student' | 'guest';
  text: string;
}

export interface SeedConversation {
  initiator: 'student' | 'ai';
  guestProfile: {
    name: string;
    personality: string[];
    preferences: string[];
    requirements: string[];
    brief: string | null;
  };
  studentRole: string;
  meaning: string | null;
  referenceDialogues: SeedDialogueLine[];
  rules: Array<{ key: string; text: string }>;
  simulationFacts: SeedFact[];
  simulationEvents: SimulationEvent[];
  adaptivePrompts: Array<{
    triggerKey: string;
    utterance: string;
    competence: string;
  }>;
  objectiveRules: Array<{
    objectiveKey: string;
    rule: string;
    required: boolean;
  }>;
  expectedOutcome: { kind: string; requirements: string[] } | null;
}

export interface SeedQuestion {
  questionText: string;
  referenceAnswer: string | null;
  expectedPoints: string[];
}

export interface SeedVocabReference {
  referenceText: string;
  textKind: 'word' | 'phrase' | 'sentence';
}

export interface SeedScenario {
  slug: string;
  title: string;
  summary: string;
  objectives: SeedObjective[];
  context: {
    setting: string;
    studentRole: string;
    brief: string;
    facts: SeedFact[];
    notes: string;
  };
  materials?: Material;
  conversation?: SeedConversation;
  activity?: { questions: SeedQuestion[] };
  vocabFocus?: { references: SeedVocabReference[] };
}

export interface SeedUnit {
  slug: string;
  title: string;
  summary: string;
  objectives: SeedObjective[];
  materials: Material;
  scenarios: SeedScenario[];
}

const DEVELOPMENT_NOTES =
  'Development seed fixture for local catalog and activity flows. ' +
  'Not researcher-approved academic content; do not use for research data.';

const UNIT_ONE: SeedUnit = {
  slug: 'telephone-courtesy-and-reservations',
  title: 'Telephone Courtesy & Reservations',
  summary:
    'Answer incoming restaurant calls with warmth, take accurate table reservations, and confirm every booking detail before the call ends.',
  objectives: [
    {
      key: 'answer-professionally',
      text: 'Answer the telephone using the restaurant standard greeting within three rings.',
    },
    {
      key: 'capture-reservation-details',
      text: "Collect the guest's name, party size, date, time, and contact number accurately.",
    },
    {
      key: 'confirm-and-close',
      text: 'Read the reservation back, confirm seating preferences, and close the call politely.',
    },
  ],
  materials: materialDoc([
    heading(2, 'Talking to guests on the telephone'),
    paragraph(
      'A telephone reservation is often the first contact a guest has with the restaurant. Your voice, pace, and clarity set the expectation for the whole evening, so the call should sound organised even when the dining room is busy.',
    ),
    bulletList([
      'Answer within three rings and greet the caller with the restaurant name.',
      'Listen for the essential details: name, date, time, party size, and phone number.',
      'Offer only times and tables that are actually available.',
      'Repeat the booking back before the guest hangs up.',
    ]),
    heading(2, 'A standard reservation greeting'),
    blockquote(
      'Good evening, The Lobby Grill. This is Alya speaking. How may I help you?',
    ),
    heading(2, 'What to capture on every call'),
    table(
      ['Stage', 'What you say', 'What you record'],
      [
        [
          'Open the call',
          'Restaurant name, your name, an offer to help',
          'Time of the call',
        ],
        [
          'Take the request',
          'Clarify date, time, and party size',
          'Booking date, time, number of guests',
        ],
        [
          'Handle preferences',
          'Describe seating or dietary options honestly',
          'Window, quiet corner, high chair, allergies',
        ],
        [
          'Confirm',
          'Repeat name, time, party size, phone number',
          'Confirmed booking details in the reservation book',
        ],
      ],
    ),
    paragraph(
      'If the requested time is unavailable, say so plainly and offer the nearest alternative. Guests appreciate a clear answer more than a hopeful one.',
    ),
  ]),
  scenarios: [
    {
      slug: 'table-reservation-call',
      title: 'Taking a Dinner Reservation by Phone',
      summary:
        'A guest calls a busy hotel restaurant to book a table for four on Friday evening and asks about window seating.',
      objectives: [
        {
          key: 'capture-reservation',
          text: 'Capture the guest name, party size, date, time, and phone number.',
        },
        {
          key: 'offer-alternative',
          text: 'Offer an alternative time politely when the requested slot is unavailable.',
        },
      ],
      context: {
        setting: 'Hotel restaurant reservations desk',
        studentRole: 'Reservation host',
        brief:
          'Answer the call, take the booking, and confirm every detail before the guest hangs up.',
        facts: [
          {
            key: 'restaurant_name',
            description: 'Restaurant the host represents',
            value: 'The Lobby Grill',
          },
          {
            key: 'service_hours',
            description: 'Dinner service hours',
            value: 'Daily 18:00–23:00, last order 22:30',
          },
          {
            key: 'requested_slot',
            description: 'Time requested by the guest',
            value: 'Friday at 19:30',
          },
          {
            key: 'window_availability',
            description: 'Seating available for the requested evening',
            value: 'Window table for four at 20:00; 19:30 is fully booked',
          },
          {
            key: 'holding_policy',
            description: 'How long a reservation is held',
            value: 'Reservations are held for 15 minutes past the booking time',
          },
          {
            key: 'birthday_cake',
            description: 'Cake request policy',
            value:
              'A small chocolate cake can be arranged with 24 hours notice',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      materials: materialDoc([
        heading(2, 'Call checklist'),
        orderedList([
          'Greet the caller with the restaurant name and your name.',
          'Ask for the date, time, and number of guests.',
          'Check the reservation book before promising a table.',
          'Offer 20:00 if 19:30 is unavailable.',
          'Record the birthday cake request and the phone number.',
          'Repeat the confirmed booking before closing the call.',
        ]),
      ]),
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Mrs. Ratna Kusuma',
          personality: ['friendly', 'organised', 'slightly hurried'],
          preferences: ['window table', 'quiet corner away from the buffet'],
          requirements: [
            'table for four on Friday',
            'dinner at 19:30 or later',
            'birthday cake',
          ],
          brief:
            'Calling The Lobby Grill to book a birthday dinner for four. Will accept 20:00 if 19:30 is not available and wants a small cake.',
        },
        studentRole: 'Reservation host',
        meaning:
          'Take a complete, accurate reservation and confirm it before the call ends.',
        referenceDialogues: [
          { speaker: 'guest', text: 'Good evening. Is this The Lobby Grill?' },
          {
            speaker: 'student',
            text: 'Good evening, The Lobby Grill. This is Alya speaking. How may I help you?',
          },
          {
            speaker: 'guest',
            text: "I'd like to book a table for four this Friday, around half past seven.",
          },
          {
            speaker: 'student',
            text: 'Certainly. May I have your name, please?',
          },
          {
            speaker: 'guest',
            text: "Ratna Kusuma. Could we sit by the window? It's my wife's birthday.",
          },
          {
            speaker: 'student',
            text: "Thank you, Mrs. Kusuma. We have a window table at eight o'clock; half past seven is fully booked. Would eight o'clock suit you?",
          },
          {
            speaker: 'guest',
            text: 'Eight is fine. Could you arrange a small birthday cake as well?',
          },
          {
            speaker: 'student',
            text: "Of course. I'll note the birthday cake. May I confirm your phone number?",
          },
          { speaker: 'guest', text: "It's 0812 555 0147." },
          {
            speaker: 'student',
            text: "Thank you. I've booked a window table for four at eight o'clock this Friday under Kusuma, with a birthday cake. We hold tables for fifteen minutes. Is there anything else?",
          },
          { speaker: 'guest', text: "No, that's everything. Thank you." },
        ],
        rules: [
          {
            key: 'stay-in-role',
            text: 'Speak only as the reservation host; the guest is calling by telephone.',
          },
          {
            key: 'do-not-invent-availability',
            text: 'Offer only the seating and times recorded in the simulation facts.',
          },
          {
            key: 'confirm-before-closing',
            text: 'Repeat name, party size, date, time, and phone number before ending the call.',
          },
        ],
        simulationFacts: [
          {
            key: 'restaurant_name',
            description: 'Restaurant the host represents',
            value: 'The Lobby Grill',
          },
          {
            key: 'service_hours',
            description: 'Dinner service hours',
            value: 'Daily 18:00–23:00, last order 22:30',
          },
          {
            key: 'requested_slot',
            description: 'Time requested by the guest',
            value: 'Friday at 19:30',
          },
          {
            key: 'window_availability',
            description: 'Seating available for the requested evening',
            value: 'Window table for four at 20:00; 19:30 is fully booked',
          },
          {
            key: 'holding_policy',
            description: 'How long a reservation is held',
            value: 'Reservations are held for 15 minutes past the booking time',
          },
          {
            key: 'birthday_cake',
            description: 'Cake request policy',
            value:
              'A small chocolate cake can be arranged with 24 hours notice',
          },
        ],
        simulationEvents: [
          {
            key: 'booking-confirmed',
            trigger: 'The host offers 20:00 and the guest accepts',
            outcomes: [
              {
                key: 'reservation-recorded',
                description:
                  'A window table for four is booked for Friday at 20:00',
                factKeys: ['requested_slot', 'window_availability'],
              },
            ],
          },
          {
            key: 'cake-requested',
            trigger: 'The guest asks for a birthday cake',
            outcomes: [
              {
                key: 'cake-noted',
                description:
                  'The birthday cake request is recorded on the booking',
                factKeys: ['birthday_cake'],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'guest-requests-1930',
            utterance: 'Half past seven would be ideal for us.',
            competence:
              'Explaining availability and offering an alternative time',
          },
          {
            triggerKey: 'guest-asks-window',
            utterance: 'Could we have a table by the window?',
            competence: 'Describing seating options politely',
          },
          {
            triggerKey: 'student-silent',
            utterance: 'Sorry, are you still there?',
            competence: 'Keeping the caller informed during the call',
          },
        ],
        objectiveRules: [
          {
            objectiveKey: 'capture-reservation',
            rule: 'The host collects the guest name, party size, date, time, and phone number.',
            required: true,
          },
          {
            objectiveKey: 'offer-alternative',
            rule: 'The host offers 20:00 after 19:30 is declined by the guest.',
            required: true,
          },
        ],
        expectedOutcome: {
          kind: 'reservation_confirmed',
          requirements: [
            'Guest name and phone number recorded',
            'Party of four',
            'Friday at 20:00',
            'Window table requested',
            'Birthday cake noted',
          ],
        },
      },
      activity: {
        questions: [
          {
            questionText:
              "Good evening, I'd like to book a table for four this Friday.",
            referenceAnswer:
              'Good evening! Certainly. May I ask what time you would like to dine?',
            expectedPoints: [
              'Greets the guest and offers help',
              'Confirms the party size',
              'Asks for the preferred dining time',
            ],
          },
          {
            questionText:
              "Do you have a table by the window? It's my wife's birthday.",
            referenceAnswer:
              'We do have a window table at eight o’clock. May I note the birthday for you?',
            expectedPoints: [
              'Acknowledges the birthday',
              'Describes window availability accurately',
              'Offers the alternative time clearly',
            ],
          },
          {
            questionText: 'Half past seven is a little early for us.',
            referenceAnswer:
              'I understand. Eight o’clock is available by the window — would that suit you?',
            expectedPoints: [
              'Accepts the guest preference politely',
              'Offers the later seating',
              'Confirms the guest accepts the new time',
            ],
          },
          {
            questionText: 'Could you arrange a birthday cake for us?',
            referenceAnswer:
              'Certainly. A small chocolate cake can be arranged with 24 hours notice. Shall I add it to the booking?',
            expectedPoints: [
              'Confirms a cake can be arranged',
              'Mentions the notice period',
              'Records the request on the booking',
            ],
          },
          {
            questionText:
              'Sorry, what name did you say you wanted on the booking?',
            referenceAnswer:
              'The booking is under Kusuma — K-U-S-U-M-A. Shall I spell it again?',
            expectedPoints: [
              'Repeats the name clearly',
              'Spells the surname for accuracy',
              'Checks the guest is satisfied',
            ],
          },
          {
            questionText: "So that's four people at eight, right?",
            referenceAnswer:
              "That's right: four guests at eight o'clock, window table, with a birthday cake. We hold the table for fifteen minutes.",
            expectedPoints: [
              'Confirms party size and time',
              'Mentions the window table and cake',
              'Explains the holding policy and closes politely',
            ],
          },
        ],
      },
      vocabFocus: {
        references: [
          { referenceText: 'reservation', textKind: 'word' },
          { referenceText: 'party size', textKind: 'phrase' },
          { referenceText: 'fully booked', textKind: 'phrase' },
          { referenceText: 'window table', textKind: 'phrase' },
          { referenceText: 'to hold a table', textKind: 'phrase' },
          { referenceText: 'birthday cake', textKind: 'phrase' },
          {
            referenceText: 'May I have your name, please?',
            textKind: 'sentence',
          },
          {
            referenceText:
              "I've booked a table for four at eight o'clock this Friday.",
            textKind: 'sentence',
          },
        ],
      },
    },
    {
      slug: 'changing-a-reservation',
      title: 'Changing an Existing Reservation',
      summary:
        "A returning guest calls to move tonight's booking from 19:00 to 20:00 and add one more guest.",
      objectives: [
        {
          key: 'locate-booking',
          text: 'Find the existing booking from the guest name and original time.',
        },
        {
          key: 'update-booking',
          text: 'Move the time, add one cover, and reconfirm the updated details.',
        },
      ],
      context: {
        setting: 'Hotel restaurant reservations desk',
        studentRole: 'Reservation host',
        brief:
          'Locate the reservation, apply the requested change, and confirm the new details.',
        facts: [
          {
            key: 'booking_on_file',
            description: 'Reservation currently recorded',
            value: 'Kusuma, four guests, tonight at 19:00, window table',
          },
          {
            key: 'new_availability',
            description: 'Availability after the requested change',
            value: '20:00 can seat five guests at a window table',
          },
          {
            key: 'change_policy',
            description: 'Deadline for changing a booking',
            value: 'Changes are accepted up to two hours before the booking',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Mrs. Ratna Kusuma',
          personality: ['apologetic', 'clear', 'appreciative'],
          preferences: ['keeping the window table'],
          requirements: [
            'move the booking to 20:00',
            'add one guest',
            'keep the birthday cake request',
          ],
          brief:
            'Calling to change a booking made earlier today: four guests at 19:00 becomes five guests at 20:00.',
        },
        studentRole: 'Reservation host',
        meaning:
          'Update an existing reservation without losing any confirmed detail.',
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Hello, I called earlier about a table for four tonight. Could we change it?',
          },
          {
            speaker: 'student',
            text: 'Of course. May I confirm the name and the time on the booking?',
          },
          { speaker: 'guest', text: "Kusuma, at seven o'clock." },
          {
            speaker: 'student',
            text: "Thank you, Mrs. Kusuma. I have four guests at seven o'clock tonight. What would you like to change?",
          },
          {
            speaker: 'guest',
            text: 'My sister is joining us, so we need five seats, and eight would suit her better.',
          },
          {
            speaker: 'student',
            text: 'Let me check. Yes, we can seat five by the window at eight o’clock. Shall I move the booking?',
          },
          {
            speaker: 'guest',
            text: 'Yes, please. And we still want the birthday cake.',
          },
          {
            speaker: 'student',
            text: 'The cake is still on the booking. I’ve moved you to five guests at eight o’clock tonight under Kusuma, window table. Is that correct?',
          },
          { speaker: 'guest', text: 'That’s perfect, thank you.' },
        ],
        rules: [
          {
            key: 'verify-before-change',
            text: 'Confirm the guest name and original booking time before changing anything.',
          },
          {
            key: 'preserve-existing-details',
            text: 'Keep the window table and birthday cake request on the updated booking.',
          },
          {
            key: 'read-back',
            text: 'Read the updated booking back before ending the call.',
          },
        ],
        simulationFacts: [
          {
            key: 'booking_on_file',
            description: 'Reservation currently recorded',
            value: 'Kusuma, four guests, tonight at 19:00, window table',
          },
          {
            key: 'new_availability',
            description: 'Availability after the requested change',
            value: '20:00 can seat five guests at a window table',
          },
          {
            key: 'change_policy',
            description: 'Deadline for changing a booking',
            value: 'Changes are accepted up to two hours before the booking',
          },
        ],
        simulationEvents: [
          {
            key: 'booking-moved',
            trigger: 'The host confirms the 20:00 seating for five',
            outcomes: [
              {
                key: 'updated-booking',
                description:
                  'The booking now shows five guests at 20:00 with a window table',
                factKeys: ['booking_on_file', 'new_availability'],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'guest-unsure-of-time',
            utterance: 'I think it was seven, but I’m not completely sure.',
            competence: 'Verifying booking details before making changes',
          },
          {
            triggerKey: 'guest-mentions-sister',
            utterance: 'My sister decided to join us at the last minute.',
            competence: 'Adjusting the party size without losing the table',
          },
        ],
        objectiveRules: [
          {
            objectiveKey: 'locate-booking',
            rule: 'The host verifies the guest name and original time before editing.',
            required: true,
          },
          {
            objectiveKey: 'update-booking',
            rule: 'The host moves the booking to 20:00 for five guests and keeps the cake request.',
            required: true,
          },
        ],
        expectedOutcome: {
          kind: 'reservation_updated',
          requirements: [
            'Booking found under Kusuma',
            'Time changed from 19:00 to 20:00',
            'Party size changed from four to five',
            'Window table preserved',
            'Birthday cake preserved',
          ],
        },
      },
    },
  ],
};

const UNIT_TWO: SeedUnit = {
  slug: 'menu-talk-and-order-taking',
  title: 'Menu Talk & Order Taking',
  summary:
    'Describe dishes with confidence, answer dietary questions accurately, and take orders that reach the kitchen exactly as the guest asked.',
  objectives: [
    {
      key: 'describe-dish',
      text: 'Describe a dish using its main ingredients, cooking method, and flavour profile.',
    },
    {
      key: 'clarify-allergens',
      text: 'Answer allergen and dietary questions accurately without guessing.',
    },
    {
      key: 'take-order-accurately',
      text: 'Repeat each order back with cooking preferences and dietary notes.',
    },
  ],
  materials: materialDoc([
    heading(2, 'Describing dishes with confidence'),
    paragraph(
      'Guests decide what to order from what they hear, not only from what they read. A clear description of ingredients, cooking method, and flavour helps a guest choose well and prevents mistakes later in service.',
    ),
    table(
      ['Dish', 'Key ingredients', 'Watch-outs'],
      [
        [
          'Grilled snapper',
          'Snapper, lemon butter, seasonal greens',
          'Gluten-free without bread; contains dairy in the butter',
        ],
        [
          'Slow-roasted beef short rib',
          'Short rib, garlic mash, red wine jus',
          'Contains dairy in the mash; not suitable for dairy-free guests',
        ],
        [
          'Pumpkin and ginger soup',
          'Pumpkin, ginger, coconut cream, toasted seeds',
          'Vegetarian and gluten-free; contains coconut',
        ],
      ],
    ),
    heading(2, 'Useful phrases on the floor'),
    bulletList([
      'May I recommend the grilled snapper? It is served with lemon butter and seasonal greens.',
      'The soup of the day is pumpkin and ginger — it is vegetarian and gluten-free.',
      'For guests avoiding dairy, the snapper can be prepared without the butter.',
      'So that is one snapper without butter and one short rib, medium. Is that correct?',
    ]),
    paragraph(
      'When a guest mentions an allergy, repeat the request back and note it clearly on the order. If you are unsure about an ingredient, check with the kitchen instead of guessing.',
    ),
  ]),
  scenarios: [
    {
      slug: 'presenting-the-daily-specials',
      title: 'Presenting the Daily Specials',
      summary:
        "A guest asks about today's chef specials, cooking methods, and gluten-free options.",
      objectives: [
        {
          key: 'describe-specials',
          text: 'Present two specials with ingredients, cooking method, and price.',
        },
        {
          key: 'clarify-allergens',
          text: 'Explain which dishes suit a gluten-free guest and why.',
        },
        {
          key: 'recommend-pairing',
          text: 'Recommend a drink that complements the chosen dish.',
        },
      ],
      context: {
        setting: 'Hotel fine-dining restaurant',
        studentRole: 'Waiter',
        brief:
          "Present the specials clearly, answer the guest's dietary questions, and recommend a pairing.",
        facts: [
          {
            key: 'daily_specials',
            description: 'Chef specials available this evening',
            value: [
              'Grilled snapper with lemon butter and seasonal greens — IDR 185.000',
              'Slow-roasted beef short rib with garlic mash — IDR 245.000',
              'Pumpkin and ginger soup with toasted seeds — IDR 95.000',
            ],
          },
          {
            key: 'dietary_notes',
            description: 'Allergen information for the specials',
            value:
              'The snapper is gluten-free without bread but contains dairy; the soup is vegetarian and gluten-free; the short rib contains dairy',
          },
          {
            key: 'pairings',
            description: 'Recommended drink pairings',
            value:
              'Sauvignon blanc with the snapper; a light lager with the short rib; ginger tea with the soup',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Mr. Daniel Tan',
          personality: ['curious', 'careful about ingredients', 'relaxed'],
          preferences: ['lighter dishes', 'gluten-free options'],
          requirements: [
            'two recommendations',
            'clear allergen information',
            'a drink pairing',
          ],
          brief:
            'Dining alone and avoiding gluten. Wants two recommendations and will ask whether the dishes contain dairy.',
        },
        studentRole: 'Waiter',
        meaning:
          'Help the guest choose confidently by describing the specials and their dietary suitability.',
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Good evening. What would you recommend from the specials tonight?',
          },
          {
            speaker: 'student',
            text: 'Good evening. Tonight we have a grilled snapper with lemon butter and seasonal greens, and a slow-roasted beef short rib with garlic mash.',
          },
          {
            speaker: 'guest',
            text: 'I am avoiding gluten. Are either of those suitable?',
          },
          {
            speaker: 'student',
            text: 'The snapper is gluten-free when served without bread, though the lemon butter contains dairy. The short rib contains dairy in the mash.',
          },
          {
            speaker: 'guest',
            text: 'And the soup? Is that gluten-free as well?',
          },
          {
            speaker: 'student',
            text: 'Yes, the pumpkin and ginger soup is vegetarian and gluten-free, and it is served with toasted seeds.',
          },
          {
            speaker: 'guest',
            text: 'The snapper sounds good. What would you pair with it?',
          },
          {
            speaker: 'student',
            text: 'A Sauvignon blanc works nicely with the lemon butter. If you prefer something warm, ginger tea is also a good match.',
          },
          {
            speaker: 'guest',
            text: 'I’ll take the snapper and a glass of Sauvignon blanc, then.',
          },
        ],
        rules: [
          {
            key: 'describe-not-sell',
            text: 'Describe dishes factually; describe only the specials and prices in the facts.',
          },
          {
            key: 'never-guess-allergens',
            text: 'State allergen information only as recorded; offer to check with the kitchen when unsure.',
          },
          {
            key: 'one-pairing',
            text: 'Recommend one drink pairing that matches the chosen dish.',
          },
        ],
        simulationFacts: [
          {
            key: 'daily_specials',
            description: 'Chef specials available this evening',
            value: [
              'Grilled snapper with lemon butter and seasonal greens — IDR 185.000',
              'Slow-roasted beef short rib with garlic mash — IDR 245.000',
              'Pumpkin and ginger soup with toasted seeds — IDR 95.000',
            ],
          },
          {
            key: 'dietary_notes',
            description: 'Allergen information for the specials',
            value:
              'The snapper is gluten-free without bread but contains dairy; the soup is vegetarian and gluten-free; the short rib contains dairy',
          },
          {
            key: 'pairings',
            description: 'Recommended drink pairings',
            value:
              'Sauvignon blanc with the snapper; a light lager with the short rib; ginger tea with the soup',
          },
        ],
        simulationEvents: [
          {
            key: 'dish-chosen',
            trigger: 'The guest chooses the grilled snapper',
            outcomes: [
              {
                key: 'order-noted',
                description: 'The snapper is noted as the main course',
                factKeys: ['daily_specials'],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'guest-asks-gluten',
            utterance: 'Which dishes are gluten-free?',
            competence: 'Explaining dietary suitability accurately',
          },
          {
            triggerKey: 'guest-asks-dairy',
            utterance: 'Does the snapper contain any dairy?',
            competence: 'Describing ingredients without guessing',
          },
        ],
        objectiveRules: [
          {
            objectiveKey: 'describe-specials',
            rule: 'The waiter presents at least two specials with ingredients and price.',
            required: true,
          },
          {
            objectiveKey: 'clarify-allergens',
            rule: 'The waiter explains the gluten and dairy status of the dishes accurately.',
            required: true,
          },
          {
            objectiveKey: 'recommend-pairing',
            rule: 'The waiter recommends one drink that complements the chosen dish.',
            required: true,
          },
        ],
        expectedOutcome: {
          kind: 'recommendation_accepted',
          requirements: [
            'Two specials described',
            'Gluten-free option identified',
            'Dairy content clarified',
            'Drink pairing offered',
          ],
        },
      },
      vocabFocus: {
        references: [
          { referenceText: 'house special', textKind: 'phrase' },
          { referenceText: 'grilled', textKind: 'word' },
          { referenceText: 'gluten-free', textKind: 'word' },
          { referenceText: 'vegetarian', textKind: 'word' },
          { referenceText: 'seasonal greens', textKind: 'phrase' },
          { referenceText: 'to pair with', textKind: 'phrase' },
          { referenceText: 'allergen', textKind: 'word' },
          {
            referenceText: 'May I recommend the grilled snapper?',
            textKind: 'sentence',
          },
          {
            referenceText:
              'The soup of the day is pumpkin and ginger, and it is gluten-free.',
            textKind: 'sentence',
          },
        ],
      },
    },
    {
      slug: 'taking-a-dinner-order',
      title: 'Taking a Dinner Order',
      summary:
        'A table of three orders starters and mains, with one guest avoiding dairy.',
      objectives: [
        {
          key: 'capture-order',
          text: 'Record each starter, main, and drink against the correct guest.',
        },
        {
          key: 'note-dietary',
          text: 'Note the dairy-free request and confirm how the kitchen will handle it.',
        },
        {
          key: 'repeat-order',
          text: 'Repeat the complete order back before sending it to the kitchen.',
        },
      ],
      context: {
        setting: 'Hotel restaurant dining room, table 12',
        studentRole: 'Waiter',
        brief:
          'Take a three-course order for three guests, handle one dairy-free request, and repeat the order back.',
        facts: [
          {
            key: 'table',
            description: 'Table being served',
            value: 'Table 12, three guests',
          },
          {
            key: 'kitchen_note',
            description: 'How the kitchen handles dairy-free requests',
            value:
              'The short rib can be served with olive-oil mash for dairy-free guests',
          },
          {
            key: 'starters',
            description: 'Starters available this evening',
            value: [
              'Pumpkin and ginger soup — IDR 95.000',
              'Caesar salad — IDR 110.000',
              'Garlic bread — IDR 65.000',
            ],
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Ms. Sofia Ramirez',
          personality: ['decisive', 'polite', 'mindful of ingredients'],
          preferences: ['sharing starters', 'dairy-free main course'],
          requirements: [
            'two shared starters',
            'one dairy-free main',
            'sparkling water for the table',
          ],
          brief:
            'Ordering for a table of three. Will ask whether the short rib can be made without dairy and wants two starters to share.',
        },
        studentRole: 'Waiter',
        meaning:
          'Take a complete order for three guests and confirm the dairy-free request before leaving the table.',
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'We are ready to order. Could we share two starters first?',
          },
          {
            speaker: 'student',
            text: 'Certainly. May I suggest the pumpkin and ginger soup and the Caesar salad to share?',
          },
          {
            speaker: 'guest',
            text: 'That works. For the main, I would like the beef short rib, but I cannot eat dairy.',
          },
          {
            speaker: 'student',
            text: 'The short rib is normally served with garlic mash, which contains dairy. The kitchen can prepare it with olive-oil mash instead.',
          },
          {
            speaker: 'guest',
            text: 'That would be perfect. And a large sparkling water for the table.',
          },
          {
            speaker: 'student',
            text: 'So that is one soup and one Caesar salad to share, one short rib with olive-oil mash, and a large sparkling water. Is that everything?',
          },
          { speaker: 'guest', text: 'Yes, thank you.' },
        ],
        rules: [
          {
            key: 'confirm-dietary',
            text: 'Repeat the dairy-free request back and state how the kitchen will prepare it.',
          },
          {
            key: 'order-accuracy',
            text: 'Record starters, mains, and drinks exactly as the guest states them.',
          },
          {
            key: 'repeat-before-leaving',
            text: 'Repeat the full order before leaving the table.',
          },
        ],
        simulationFacts: [
          {
            key: 'table',
            description: 'Table being served',
            value: 'Table 12, three guests',
          },
          {
            key: 'kitchen_note',
            description: 'How the kitchen handles dairy-free requests',
            value:
              'The short rib can be served with olive-oil mash for dairy-free guests',
          },
          {
            key: 'starters',
            description: 'Starters available this evening',
            value: [
              'Pumpkin and ginger soup — IDR 95.000',
              'Caesar salad — IDR 110.000',
              'Garlic bread — IDR 65.000',
            ],
          },
        ],
        simulationEvents: [
          {
            key: 'order-placed',
            trigger: 'The guest confirms the repeated order',
            outcomes: [
              {
                key: 'order-sent',
                description:
                  'The order is sent with a dairy-free note for the short rib',
                factKeys: ['kitchen_note'],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'guest-dairy-free',
            utterance: 'I cannot eat dairy — is the short rib suitable?',
            competence: 'Offering a safe modification without guessing',
          },
          {
            triggerKey: 'guest-forgets-drink',
            utterance: 'Oh, we also need something to drink.',
            competence: 'Prompting the guest for the remaining order',
          },
        ],
        objectiveRules: [
          {
            objectiveKey: 'capture-order',
            rule: 'The waiter records both starters, the main, and the drink.',
            required: true,
          },
          {
            objectiveKey: 'note-dietary',
            rule: 'The waiter confirms the dairy-free mash alternative.',
            required: true,
          },
          {
            objectiveKey: 'repeat-order',
            rule: 'The waiter repeats the complete order before leaving.',
            required: true,
          },
        ],
        expectedOutcome: {
          kind: 'order_confirmed',
          requirements: [
            'Two shared starters',
            'One short rib with olive-oil mash',
            'One large sparkling water',
            'Dairy-free note recorded',
          ],
        },
      },
      activity: {
        questions: [
          {
            questionText:
              "We'd like to share two starters. What would you suggest?",
            referenceAnswer:
              'The pumpkin and ginger soup and the Caesar salad are both easy to share. Shall I bring one of each?',
            expectedPoints: [
              'Suggests two suitable starters',
              'Confirms the sharing portion',
              'Keeps the suggestion concise',
            ],
          },
          {
            questionText: "I'd like the beef short rib, but I can't eat dairy.",
            referenceAnswer:
              'The short rib is normally served with garlic mash, which contains dairy. The kitchen can serve it with olive-oil mash instead.',
            expectedPoints: [
              'Identifies the dairy ingredient',
              'Offers the olive-oil mash alternative',
              'Confirms the request with the guest',
            ],
          },
          {
            questionText: 'Does the Caesar salad contain anchovies?',
            referenceAnswer:
              'Yes, our Caesar dressing contains anchovies. If you prefer, I can check which other starters are anchovy-free.',
            expectedPoints: [
              'Answers accurately from menu knowledge',
              'Offers an alternative',
              'Avoids guessing about ingredients',
            ],
          },
          {
            questionText: 'Sorry, could you repeat what I ordered?',
            referenceAnswer:
              'Of course: one short rib with olive-oil mash, no dairy, and a large sparkling water for the table.',
            expectedPoints: [
              'Repeats the order accurately',
              'Mentions the dairy-free preparation',
              'Checks the guest is satisfied',
            ],
          },
          {
            questionText:
              'One more thing — could we get some extra napkins, please?',
            referenceAnswer:
              'Certainly. I’ll bring extra napkins right away. Is there anything else I can get you?',
            expectedPoints: [
              'Acknowledges the request promptly',
              'Confirms what will be brought',
              'Offers further help',
            ],
          },
          {
            questionText: 'How long will the starters take?',
            referenceAnswer:
              'The starters usually take about ten minutes. I’ll check with the kitchen and let you know if there is any delay.',
            expectedPoints: [
              'Gives a realistic time estimate',
              'Offers to confirm with the kitchen',
              'Keeps the guest informed',
            ],
          },
        ],
      },
    },
  ],
};

export const SEED_UNITS: readonly SeedUnit[] = [UNIT_ONE, UNIT_TWO];
