import type { SeedUnit, SeedVocabularyItem } from '../seed-content';
import {
  bulletList,
  DEVELOPMENT_NOTES,
  heading,
  materialDoc,
  orderedList,
  paragraph,
  table,
} from './rich-text';

/**
 * Unit 5 — Handling Complaint.
 *
 * Transcribed from the client-supplied sources:
 * - learning content: `iSERVE_UNIT 5 HANDLING COMPLAINT.docx`
 *   (https://docs.google.com/document/d/1C7u5n9HllgH1JIEbdGykn67mEJcLFIYp/edit)
 * - Catch the Point bank: `CATCH THE POINT — Unit 5`
 *   (https://docs.google.com/document/d/1jJx_DhsqK8PHKkgdzEqQYlzAI_BM0SvG/edit)
 *
 * The learning document supplies guest profiles, reference conversations,
 * complaint reports and explicit simulation events, but no developer-format
 * system prompt or knowledge base equivalent to Unit 2. Everything under a
 * `// DERIVED` marker is therefore derived from that material and still needs
 * academic validation. Timings, recovery gestures and restaurant policies are
 * fictional simulation data, not confirmed restaurant facts.
 */

export const UNIT_FIVE_LEARN_STAGES: ReadonlyArray<{
  stage: string;
  expectedBehaviour: string;
}> = [
  {
    stage: 'L – Listening',
    expectedBehaviour:
      'Listen attentively; identify concerns without interrupting.',
  },
  {
    stage: 'E – Empathy',
    expectedBehaviour:
      'Acknowledge the guest\u2019s feelings and demonstrate understanding.',
  },
  {
    stage: 'A – Apologize',
    expectedBehaviour: 'Offer a sincere apology without blaming others.',
  },
  {
    stage: 'R – Resolve',
    expectedBehaviour: 'Clarify the issue and negotiate a realistic solution.',
  },
  {
    stage: 'N – Notify',
    expectedBehaviour:
      'Inform the relevant team, confirm the next action, and follow up.',
  },
];

export const UNIT_FIVE_VOCABULARY: readonly SeedVocabularyItem[] = [
  { english: 'Complaint', meaningInIndonesian: 'Keluhan' },
  { english: 'Dissatisfaction', meaningInIndonesian: 'Ketidakpuasan' },
  { english: 'Disappointment', meaningInIndonesian: 'Kekecewaan' },
  { english: 'Frustration', meaningInIndonesian: 'Rasa frustrasi' },
  { english: 'Inconvenience', meaningInIndonesian: 'Ketidaknyamanan' },
  {
    english: 'Acknowledge',
    meaningInIndonesian: 'Mengakui atau menunjukkan pemahaman',
  },
  { english: 'Empathy', meaningInIndonesian: 'Empati' },
  {
    english: 'Sincerely apologize',
    meaningInIndonesian: 'Meminta maaf dengan tulus',
  },
  { english: 'Concern', meaningInIndonesian: 'Kekhawatiran' },
  { english: 'Clarify', meaningInIndonesian: 'Memperjelas' },
  { english: 'Misunderstanding', meaningInIndonesian: 'Kesalahpahaman' },
  { english: 'Incorrect order', meaningInIndonesian: 'Pesanan yang salah' },
  {
    english: 'Delayed service',
    meaningInIndonesian: 'Pelayanan yang terlambat',
  },
  {
    english: 'Insufficient attention',
    meaningInIndonesian: 'Kurangnya perhatian',
  },
  { english: 'Food quality', meaningInIndonesian: 'Kualitas makanan' },
  { english: 'Food temperature', meaningInIndonesian: 'Suhu makanan' },
  { english: 'Replacement', meaningInIndonesian: 'Penggantian' },
  { english: 'Alternative', meaningInIndonesian: 'Pilihan alternatif' },
  {
    english: 'Appropriate solution',
    meaningInIndonesian: 'Solusi yang sesuai',
  },
  { english: 'Resolve', meaningInIndonesian: 'Menyelesaikan masalah' },
  { english: 'Compensation', meaningInIndonesian: 'Kompensasi' },
  {
    english: 'Complimentary',
    meaningInIndonesian: 'Diberikan secara cuma-cuma',
  },
  { english: 'Gesture of goodwill', meaningInIndonesian: 'Bentuk itikad baik' },
  {
    english: 'Authorization',
    meaningInIndonesian: 'Persetujuan atau pemberian wewenang',
  },
  {
    english: 'Escalate',
    meaningInIndonesian: 'Meneruskan kepada pihak berwenang',
  },
  {
    english: 'Service recovery',
    meaningInIndonesian: 'Pemulihan kualitas pelayanan',
  },
  { english: 'Billing adjustment', meaningInIndonesian: 'Penyesuaian tagihan' },
  {
    english: 'Manage expectations',
    meaningInIndonesian: 'Mengelola ekspektasi',
  },
  {
    english: 'Estimated preparation time',
    meaningInIndonesian: 'Perkiraan waktu persiapan',
  },
  {
    english: 'Follow-up action',
    meaningInIndonesian: 'Tindakan tindak lanjut',
  },
  { english: 'Accountability', meaningInIndonesian: 'Tanggung jawab' },
  { english: 'Monitor', meaningInIndonesian: 'Memantau' },
  {
    english: 'Valuable feedback',
    meaningInIndonesian: 'Masukan yang berharga',
  },
  {
    english: 'Exceed expectations',
    meaningInIndonesian: 'Melampaui ekspektasi',
  },
  {
    english: 'Restore confidence',
    meaningInIndonesian: 'Memulihkan kepercayaan',
  },
];

export const UNIT_FIVE_FUNCTIONAL_EXPRESSIONS: ReadonlyArray<{
  communicativeFunction: string;
  expression: string;
}> = [
  {
    communicativeFunction: 'Acknowledging',
    expression: 'Thank you for bringing this matter to my attention.',
  },
  {
    communicativeFunction: 'Active listening',
    expression: 'May I confirm that I have understood your concerns correctly?',
  },
  {
    communicativeFunction: 'Empathy',
    expression:
      'I completely understand how disappointing this must be for you.',
  },
  {
    communicativeFunction: 'Apology',
    expression: 'Please accept our sincere apologies for the inconvenience.',
  },
  {
    communicativeFunction: 'Responsibility',
    expression: 'We have not delivered the standard of service you expected.',
  },
  {
    communicativeFunction: 'Clarification',
    expression:
      'May I clarify a few details so that I can address your concerns properly?',
  },
  {
    communicativeFunction: 'Replacement',
    expression:
      'With your permission, I would like to arrange a freshly prepared replacement.',
  },
  {
    communicativeFunction: 'Alternative',
    expression:
      'Would you consider an alternative with a shorter preparation time?',
  },
  {
    communicativeFunction: 'Negotiation',
    expression: 'Would this arrangement be acceptable to you?',
  },
  {
    communicativeFunction: 'Expectations',
    expression:
      'I would prefer to confirm the preparation time before giving you an estimate.',
  },
  {
    communicativeFunction: 'Limitations',
    expression:
      'I\u2019m afraid I am not authorized to approve that independently.',
  },
  {
    communicativeFunction: 'Compensation',
    expression:
      'Our supervisor has authorized a complimentary beverage as a gesture of goodwill.',
  },
  {
    communicativeFunction: 'Escalation',
    expression:
      'May I arrange for our restaurant supervisor to speak with you?',
  },
  {
    communicativeFunction: 'Confirmation',
    expression: 'May I summarize the arrangements we have agreed upon?',
  },
  {
    communicativeFunction: 'Accountability',
    expression: 'I will personally monitor your order and keep you informed.',
  },
  {
    communicativeFunction: 'Follow-up',
    expression:
      'May I check whether the replacement dish is to your satisfaction?',
  },
  {
    communicativeFunction: 'Appreciation',
    expression:
      'Thank you for giving us the opportunity to resolve the situation.',
  },
  {
    communicativeFunction: 'Restoring confidence',
    expression:
      'We hope to provide you with a better dining experience on your next visit.',
  },
];

/**
 * One canonical pool per Unit; both scenarios reference the same array because
 * the configuration model is scenario-scoped.
 */
const vocabularyReferences: NonNullable<
  SeedUnit['scenarios'][number]['vocabFocus']
>['references'] = [
  { referenceText: 'Complaint', textKind: 'word' },
  { referenceText: 'Dissatisfaction', textKind: 'word' },
  { referenceText: 'Disappointment', textKind: 'word' },
  { referenceText: 'Frustration', textKind: 'word' },
  { referenceText: 'Inconvenience', textKind: 'word' },
  { referenceText: 'Acknowledge', textKind: 'word' },
  { referenceText: 'Empathy', textKind: 'word' },
  { referenceText: 'Sincerely apologize', textKind: 'phrase' },
  { referenceText: 'Concern', textKind: 'word' },
  { referenceText: 'Clarify', textKind: 'word' },
  { referenceText: 'Misunderstanding', textKind: 'word' },
  { referenceText: 'Incorrect order', textKind: 'phrase' },
  { referenceText: 'Delayed service', textKind: 'phrase' },
  { referenceText: 'Insufficient attention', textKind: 'phrase' },
  { referenceText: 'Food quality', textKind: 'phrase' },
  { referenceText: 'Food temperature', textKind: 'phrase' },
  { referenceText: 'Replacement', textKind: 'word' },
  { referenceText: 'Alternative', textKind: 'word' },
  { referenceText: 'Appropriate solution', textKind: 'phrase' },
  { referenceText: 'Resolve', textKind: 'word' },
  { referenceText: 'Compensation', textKind: 'word' },
  { referenceText: 'Complimentary', textKind: 'word' },
  { referenceText: 'Gesture of goodwill', textKind: 'phrase' },
  { referenceText: 'Authorization', textKind: 'word' },
  { referenceText: 'Escalate', textKind: 'word' },
  { referenceText: 'Service recovery', textKind: 'phrase' },
  { referenceText: 'Billing adjustment', textKind: 'phrase' },
  { referenceText: 'Manage expectations', textKind: 'phrase' },
  { referenceText: 'Estimated preparation time', textKind: 'phrase' },
  { referenceText: 'Follow-up action', textKind: 'phrase' },
  { referenceText: 'Accountability', textKind: 'word' },
  { referenceText: 'Monitor', textKind: 'word' },
  { referenceText: 'Valuable feedback', textKind: 'phrase' },
  { referenceText: 'Exceed expectations', textKind: 'phrase' },
  { referenceText: 'Restore confidence', textKind: 'phrase' },
  ...UNIT_FIVE_FUNCTIONAL_EXPRESSIONS.map(({ expression }) => ({
    referenceText: expression,
    textKind: 'sentence' as const,
  })),
];

const UNIT_FIVE_OBJECTIVES: SeedUnit['objectives'] = [
  { key: 'learn-listening', text: UNIT_FIVE_LEARN_STAGES[0].expectedBehaviour },
  { key: 'learn-empathy', text: UNIT_FIVE_LEARN_STAGES[1].expectedBehaviour },
  {
    key: 'learn-apologize',
    text: UNIT_FIVE_LEARN_STAGES[2].expectedBehaviour,
  },
  { key: 'learn-resolve', text: UNIT_FIVE_LEARN_STAGES[3].expectedBehaviour },
  { key: 'learn-notify', text: UNIT_FIVE_LEARN_STAGES[4].expectedBehaviour },
];

const UNIT_MATERIALS = materialDoc([
  heading(2, 'The L–E–A–R–N framework'),
  paragraph(
    'Use the five stages below to structure every complaint handling response.',
  ),
  table(
    ['Stage', 'Expected behaviour'],
    UNIT_FIVE_LEARN_STAGES.map((entry) => [
      entry.stage,
      entry.expectedBehaviour,
    ]),
  ),
  heading(2, 'Vocabulary focus'),
  table(
    ['No.', 'Vocabulary', 'Meaning in Indonesian'],
    UNIT_FIVE_VOCABULARY.map((entry, index) => [
      String(index + 1),
      entry.english,
      entry.meaningInIndonesian ?? '',
    ]),
  ),
  heading(2, 'Functional expressions focus'),
  table(
    ['Communicative function', 'Target expression'],
    UNIT_FIVE_FUNCTIONAL_EXPRESSIONS.map((entry) => [
      entry.communicativeFunction,
      entry.expression,
    ]),
  ),
  heading(2, 'Simulation and scoring notice'),
  paragraph(
    'Additional restaurant policies, timings, kitchen responses and compensation arrangements in this unit are fictional simulation data. The proposed comprehension and application scoring described by the question bank requires expert review and pilot testing before it is used for research.',
  ),
]);

export const UNIT_FIVE: SeedUnit = {
  slug: 'handling-complaint',
  title: 'Handling Complaint',
  summary:
    'Handle restaurant complaints with the L–E–A–R–N framework: listen, show empathy, apologise sincerely, negotiate a realistic solution and notify the team.',
  objectives: UNIT_FIVE_OBJECTIVES,
  materials: UNIT_MATERIALS,
  scenarios: [
    {
      slug: 'wrong-order-tight-schedule',
      sourceMetadata: {
        suggestedLevel: 'B1–B2',
        suggestedDuration: '5–8 minutes',
      },
      title: 'When the Wrong Order Meets a Tight Schedule',
      summary:
        'Michael Brown waited thirty-five minutes, received salmon instead of his grilled chicken with steamed rice, and must leave for a business meeting in twenty minutes.',
      objectives: [
        {
          key: 'listen-and-clarify',
          text: 'Establish the original order, the wrong dish and the time constraint without interrupting.',
        },
        {
          key: 'acknowledge-and-apologize',
          text: 'Acknowledge the frustration and apologise sincerely without blaming the kitchen.',
        },
        {
          key: 'negotiate-and-notify',
          text: 'Negotiate a realistic replacement within the guest\u2019s time limit, correct the bill and follow up.',
        },
      ],
      context: {
        setting: 'Ocean View Restaurant',
        studentRole: 'Waiter / Waitress',
        brief:
          'Listen, empathise, apologise, resolve the wrong order within the guest\u2019s time limit and notify the team about the follow-up action.',
        facts: [
          {
            key: 'guest_table',
            description: 'Guest and table',
            value: 'Michael Brown, table 12, one guest',
          },
          {
            key: 'original_order',
            description: 'Order originally placed',
            value: 'Grilled Chicken with steamed rice, non-spicy',
          },
          {
            key: 'dish_received',
            description: 'Dish delivered by mistake',
            value: 'Pan-Seared Salmon',
          },
          {
            key: 'waiting_time',
            description: 'Time already waited before complaining',
            value: '35 minutes',
          },
          {
            key: 'time_constraint',
            description: 'Guest schedule',
            value: 'Business meeting in 20 minutes',
          },
          {
            key: 'chicken_reestimate',
            description: 'Verified estimate for a fresh chicken',
            value: 'Approximately fifteen to twenty minutes',
          },
          {
            key: 'alternative_estimates',
            description: 'Verified short-preparation alternatives',
            value:
              'Garden Salad approximately five minutes; Pumpkin Soup approximately five to seven minutes; Mushroom Pasta approximately eight to ten minutes without chilli',
          },
          {
            key: 'replacement_order',
            description: 'Replacement accepted by the guest',
            value: 'Mushroom Pasta without chilli or spicy seasoning',
          },
          {
            key: 'billing_correction',
            description: 'Billing arrangement',
            value:
              'Incorrect salmon and cancelled chicken removed; only the Mushroom Pasta charged at IDR 85,000',
          },
          {
            key: 'recovery_gesture',
            description: 'Supervisor-approved recovery',
            value:
              'Complimentary non-alcoholic beverage: unsweetened iced tea with light ice',
          },
          {
            key: 'follow_up',
            description: 'Follow-up agreed with the guest',
            value:
              'Monitor the order, inform about delays and check satisfaction',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      materials: materialDoc([
        heading(2, 'Complaint-handling checklist'),
        orderedList([
          'Let the guest explain the problem fully before responding.',
          'Confirm the original order, the wrong dish and the delay.',
          'Apologise sincerely without blaming another team member.',
          'Check verified preparation times with the kitchen before promising anything.',
          'Offer a realistic alternative when the original dish cannot arrive in time.',
          'Correct the bill and explain the correction clearly.',
          'Ask the supervisor about any compensation; never promise it yourself.',
          'Repeat the arrangement and follow up after the replacement is served.',
        ]),
        heading(2, 'Useful language'),
        bulletList([
          'I sincerely apologize for the mistake. May I confirm that you originally ordered the Grilled Chicken with steamed rice?',
          'I cannot guarantee an exact serving time, but I will personally monitor your order and inform you immediately if there is any delay.',
          'May I confirm our arrangement?',
        ]),
      ]),
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Michael Brown',
          personality: ['impatient', 'assertive', 'reasonable'],
          preferences: [
            'non-spicy food',
            'a proper lunch rather than a light starter',
            'accurate billing',
          ],
          requirements: [
            'leave for a business meeting in twenty minutes',
            'no charge for the dish he did not order',
            'a quick and realistic recovery arrangement',
          ],
          brief:
            'Ordered Grilled Chicken with steamed rice, non-spicy, and received Pan-Seared Salmon after waiting thirty-five minutes. Must leave for a business meeting in twenty minutes. Pushes for speed, asks what the restaurant will do, questions compensation and calms down once the arrangement is realistic and verified.',
        },
        studentRole: 'Waiter / Waitress',
        meaning:
          'Resolve an incorrect order under a hard time constraint: acknowledge the failure, negotiate an achievable replacement, correct the bill and follow up.',
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Excuse me! Could you come over here for a moment, please?',
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. How may I assist you?',
          },
          {
            speaker: 'guest',
            text: "I'm afraid there's been a mistake with my order. This isn't what I ordered.",
          },
          {
            speaker: 'student',
            text: "I'm very sorry to hear that, Sir. May I know what seems to be the problem?",
          },
          {
            speaker: 'guest',
            text: "I ordered Grilled Chicken with steamed rice, but you've brought me salmon instead.",
          },
          {
            speaker: 'student',
            text: 'I sincerely apologize for the mistake. May I confirm that you originally ordered the Grilled Chicken with steamed rice instead of mashed potatoes?',
          },
          {
            speaker: 'guest',
            text: 'Exactly. I also specifically asked for non-spicy food.',
          },
          {
            speaker: 'student',
            text: 'I understand, Sir. Thank you for clarifying your order.',
          },
          {
            speaker: 'guest',
            text: "The problem is that I've already been waiting for thirty-five minutes. I really don't understand how this could happen.",
          },
          {
            speaker: 'student',
            text: 'I completely understand your frustration, especially after such a long wait. Please accept our sincere apologies for the inconvenience.',
          },
          {
            speaker: 'guest',
            text: 'I came here expecting a quick lunch, not to spend my entire afternoon waiting for food.',
          },
          {
            speaker: 'student',
            text: "You're absolutely right to expect your order to be delivered accurately and within a reasonable time. I'm sorry that we have not met your expectations.",
          },
          {
            speaker: 'guest',
            text: 'So, what are you going to do about it?',
          },
          {
            speaker: 'student',
            text: 'May I remove the incorrect dish and check with our kitchen immediately regarding the preparation of your original order?',
          },
          {
            speaker: 'guest',
            text: "How long will that take? I can't wait another thirty minutes.",
          },
          {
            speaker: 'student',
            text: 'I understand, Sir. Before giving you an estimated time, I would like to confirm the situation directly with our chef.',
          },
          {
            speaker: 'guest',
            text: 'Well, please make it quick. I have a business meeting in twenty minutes.',
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. Thank you for informing me about your schedule. Please allow me a moment to check what we can arrange for you.',
          },
          {
            speaker: 'student',
            text: 'Thank you for your patience. Our chef has confirmed that a fresh portion of Grilled Chicken would take approximately fifteen to twenty minutes.',
          },
          {
            speaker: 'guest',
            text: "Fifteen to twenty minutes? That's not going to work. I need to leave before then.",
          },
          {
            speaker: 'student',
            text: 'I completely understand. May I suggest an alternative that requires less preparation time?',
          },
          {
            speaker: 'guest',
            text: 'What alternatives do you have?',
          },
          {
            speaker: 'student',
            text: 'Our kitchen can prepare a Garden Salad in approximately five minutes or a Pumpkin Soup in approximately five to seven minutes.',
          },
          {
            speaker: 'guest',
            text: "A salad? I was hoping to have a proper lunch. I haven't eaten anything since breakfast.",
          },
          {
            speaker: 'student',
            text: 'I understand. Would you consider having a quick starter now and arranging your original main course as a takeaway?',
          },
          {
            speaker: 'guest',
            text: "I'm not sure. I won't have time to eat during the meeting either. Is there anything more substantial that you can prepare quickly?",
          },
          {
            speaker: 'student',
            text: 'Allow me to check whether our Mushroom Pasta can be prepared within your available time.',
          },
          {
            speaker: 'guest',
            text: 'Is it spicy? As I mentioned earlier, I can\u2019t tolerate spicy food.',
          },
          {
            speaker: 'student',
            text: 'Our Mushroom Pasta is normally prepared with mushrooms, garlic, cream sauce, and parmesan cheese. I will reconfirm with the chef that it can be prepared without chilli or spicy seasoning.',
          },
          {
            speaker: 'guest',
            text: 'All right. How long would that take?',
          },
          {
            speaker: 'student',
            text: 'According to our kitchen, the Mushroom Pasta can be prepared in approximately eight to ten minutes without chilli.',
          },
          {
            speaker: 'guest',
            text: "Are you sure? I don't want to be told ten minutes and then end up waiting another twenty.",
          },
          {
            speaker: 'student',
            text: 'I understand your concern. Eight to ten minutes is the chef\u2019s current estimate. I cannot guarantee an exact serving time, but I will personally monitor your order and inform you immediately if there is any delay.',
          },
          {
            speaker: 'guest',
            text: "That's reasonable, I suppose. But what about the salmon? I hope you're not expecting me to pay for something I didn't order.",
          },
          {
            speaker: 'student',
            text: 'Of course not, Sir. You should not be charged for the dish that was delivered incorrectly. I will make sure the incorrect item is removed from your order record.',
          },
          {
            speaker: 'guest',
            text: 'And how much is the Mushroom Pasta?',
          },
          {
            speaker: 'student',
            text: 'The Mushroom Pasta is eighty-five thousand rupiah, whereas your original Grilled Chicken is ninety-five thousand rupiah.',
          },
          {
            speaker: 'guest',
            text: "So I'll only be charged for the pasta?",
          },
          {
            speaker: 'student',
            text: "That's correct for the main course, Sir. The incorrect salmon and cancelled chicken will not be charged. Your other valid orders, if any, will remain on the bill.",
          },
          {
            speaker: 'guest',
            text: "I appreciate that, but considering how long I've been waiting, don't you think the restaurant should offer something for the inconvenience?",
          },
          {
            speaker: 'student',
            text: 'I understand your concern, Sir. I would be happy to discuss an appropriate service recovery gesture with my supervisor.',
          },
          {
            speaker: 'guest',
            text: "Can't you just offer me a complimentary drink?",
          },
          {
            speaker: 'student',
            text: 'I would certainly like to assist you. However, complimentary items require authorization from our supervisor. Please allow me to confirm what we can offer.',
          },
          {
            speaker: 'guest',
            text: "All right, but please don't make me wait too long.",
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. With your permission, may I send your Mushroom Pasta order to the kitchen immediately while I consult my supervisor?',
          },
          {
            speaker: 'guest',
            text: 'Yes, please do that.',
          },
          {
            speaker: 'student',
            text: 'Thank you for waiting, Sir. My supervisor has authorized a complimentary non-alcoholic beverage as a gesture of goodwill. Would you prefer fresh orange juice, iced tea, or mineral water?',
          },
          {
            speaker: 'guest',
            text: "I'll have an iced tea, please. No sugar and very little ice.",
          },
          {
            speaker: 'student',
            text: 'Certainly. One complimentary unsweetened iced tea with light ice.',
          },
          {
            speaker: 'guest',
            text: "Thank you. At least you're trying to sort things out.",
          },
          {
            speaker: 'student',
            text: 'Thank you for giving us the opportunity to resolve the situation. May I confirm our arrangement?',
          },
          {
            speaker: 'guest',
            text: 'Yes, go ahead.',
          },
          {
            speaker: 'student',
            text: 'We will replace your original order with one Mushroom Pasta prepared without chilli or spicy seasoning. The estimated preparation time is eight to ten minutes. We will also provide a complimentary unsweetened iced tea with light ice. The incorrect salmon and cancelled chicken will not be included in your bill.',
          },
          {
            speaker: 'guest',
            text: "That's correct. Could you also prepare the bill in advance? I need to leave immediately after finishing my meal.",
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. I will arrange for your bill to be ready so that you can leave promptly after your meal.',
          },
          {
            speaker: 'guest',
            text: 'Excellent. I hope everything goes smoothly this time.',
          },
          {
            speaker: 'student',
            text: 'I sincerely apologize once again for the inconvenience. I will personally follow up with our kitchen and keep you informed.',
          },
          {
            speaker: 'student',
            text: 'Excuse me, Sir. May I check whether the replacement dish is to your satisfaction?',
          },
          {
            speaker: 'guest',
            text: 'Yes, actually, the pasta is quite good. And it arrived much faster than I expected.',
          },
          {
            speaker: 'student',
            text: "I'm delighted to hear that, Sir. Is there anything else I can assist you with before your meeting?",
          },
          {
            speaker: 'guest',
            text: "No, thank you. I was quite upset earlier, but I appreciate the way you've handled the situation.",
          },
          {
            speaker: 'student',
            text: 'Thank you for your understanding and valuable feedback. We sincerely apologize for your initial experience and hope to provide you with a better dining experience on your next visit.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. I appreciate your help.',
          },
          {
            speaker: 'student',
            text: "You're most welcome, Sir. I hope your meeting goes well.",
          },
        ],
        rules: [
          {
            key: 'stay-in-role',
            text: 'Speak only as the waiter or waitress; the guest has received the wrong dish at table 12.',
          },
          {
            key: 'follow-learn',
            text: 'Structure the response as Listen, Empathy, Apologize, Resolve, Notify; identify the concern before proposing a solution.',
          },
          {
            key: 'no-blaming-others',
            text: 'Apologise sincerely and take responsibility without blaming the kitchen, another team member or the guest.',
          },
          {
            key: 'verify-every-estimate',
            text: 'Give only the verified kitchen estimates provided here; never invent a preparation time or guarantee an exact serving time.',
          },
          {
            key: 'no-unauthorised-compensation',
            text: 'Never promise a discount or complimentary item before the supervisor authorises it.',
          },
          {
            key: 'correct-the-bill',
            text: 'State that the incorrect salmon and the cancelled chicken are not charged; only valid orders remain on the bill.',
          },
          {
            key: 'notify-and-follow-up',
            text: 'Tell the guest the order is monitored and the team informed, then check satisfaction after the replacement is served.',
          },
        ],
        // DERIVED from the complaint report and reference dialogue; the source
        // has no developer-format prompt. Requires academic validation.
        simulationFacts: [
          {
            key: 'guest_identity',
            description: 'Guest and table',
            value: 'Michael Brown, table 12, one guest',
          },
          {
            key: 'original_order',
            description: 'Order originally placed',
            value: 'Grilled Chicken with steamed rice, non-spicy',
          },
          {
            key: 'dish_received',
            description: 'Wrong dish delivered',
            value: 'Pan-Seared Salmon',
          },
          {
            key: 'waiting_time',
            description: 'Waiting time before the complaint',
            value: '35 minutes',
          },
          {
            key: 'time_constraint',
            description: 'Guest schedule',
            value: 'Business meeting in 20 minutes',
          },
          {
            key: 'chicken_estimate',
            description: 'Verified estimate for fresh Grilled Chicken',
            value: 'Approximately fifteen to twenty minutes',
          },
          {
            key: 'pasta_estimate',
            description: 'Verified estimate for Mushroom Pasta without chilli',
            value: 'Approximately eight to ten minutes',
          },
          {
            key: 'salad_estimate',
            description: 'Verified estimate for Garden Salad',
            value: 'Approximately five minutes',
          },
          {
            key: 'soup_estimate',
            description: 'Verified estimate for Pumpkin Soup',
            value: 'Approximately five to seven minutes',
          },
          {
            key: 'menu_prices',
            description: 'Menu prices quoted',
            value: 'Mushroom Pasta 85,000; Grilled Chicken 95,000',
          },
          {
            key: 'recovery_gesture',
            description: 'Supervisor-authorised gesture',
            value:
              'Complimentary non-alcoholic beverage; the guest chose unsweetened iced tea with light ice',
          },
          {
            key: 'billing_correction',
            description: 'Billing outcome',
            value:
              'Incorrect salmon and cancelled chicken not charged; other valid orders remain',
          },
          {
            key: 'follow_up',
            description: 'Follow-up action',
            value:
              'Kitchen informed, order monitored, bill prepared in advance, satisfaction checked after service',
          },
        ],
        simulationEvents: [
          {
            key: 'kitchen-consultation-chicken',
            trigger:
              'The waiter asks the kitchen for the preparation time of the original order',
            outcomes: [
              {
                key: 'chicken-estimate-confirmed',
                description:
                  'The chef confirms a fresh Grilled Chicken would take approximately fifteen to twenty minutes',
                factKeys: ['chicken_estimate'],
              },
              {
                key: 'quick-alternatives-confirmed',
                description:
                  'Salad and soup preparation times are confirmed as possible quick alternatives',
                factKeys: ['salad_estimate', 'soup_estimate'],
              },
            ],
          },
          {
            key: 'kitchen-confirms-pasta',
            trigger:
              'The waiter asks whether the Mushroom Pasta can be prepared quickly without chilli',
            outcomes: [
              {
                key: 'pasta-modification-and-estimate',
                description:
                  'The kitchen confirms the pasta can be prepared without chilli in approximately eight to ten minutes',
                factKeys: ['pasta_estimate'],
              },
            ],
          },
          {
            key: 'supervisor-authorises-beverage',
            trigger:
              'The waiter asks the supervisor about a service recovery gesture',
            outcomes: [
              {
                key: 'complimentary-beverage',
                description:
                  'The supervisor authorises one complimentary non-alcoholic beverage',
                factKeys: ['recovery_gesture'],
              },
            ],
          },
          {
            key: 'billing-correction-confirmed',
            trigger:
              'The waiter corrects the bill for the incorrect salmon and cancelled chicken and prepares it in advance',
            outcomes: [
              {
                key: 'bill-corrected',
                description:
                  'The incorrect salmon and cancelled chicken are removed; the corrected bill is prepared in advance',
                factKeys: ['billing_correction'],
              },
            ],
          },
          {
            key: 'replacement-served',
            trigger: 'Time transition: the replacement meal is delivered',
            requiresEventKeys: ['kitchen-confirms-pasta'],
            outcomes: [
              {
                key: 'satisfaction-check',
                description:
                  'The waiter checks whether the replacement dish is satisfactory and offers further assistance',
                factKeys: ['follow_up'],
              },
            ],
          },
        ],
        // DERIVED from the reference dialogue's own repair moments; the source
        // supplies no adaptive prompt table for Unit 5.
        adaptivePrompts: [
          {
            triggerKey: 'unsupported-estimate',
            utterance:
              'Are you sure? I don\u2019t want to wait another twenty minutes.',
            competence: 'Managing expectations without unsupported promises',
          },
          {
            triggerKey: 'unauthorised-compensation',
            utterance: "Can't you just give me a free main course?",
            competence: 'Explaining authority limits and escalating',
          },
          {
            triggerKey: 'bill-not-corrected',
            utterance:
              'I hope you\u2019re not expecting me to pay for the salmon.',
            competence: 'Billing correction',
          },
          {
            triggerKey: 'apology-missing',
            utterance: 'You still haven\u2019t apologised for this.',
            competence: 'Sincere apology',
          },
          {
            triggerKey: 'detail-misremembered',
            utterance: 'I asked for steamed rice, not mashed potatoes.',
            competence: 'Active listening and repair',
          },
          {
            triggerKey: 'follow-up-missing',
            utterance: 'Is anyone going to check whether this is right?',
            competence: 'Follow-up action',
          },
        ],
        // DERIVED: one rule per LEARN stage, restricted to this scenario's
        // evidence. Requires academic validation before assessment use.
        objectiveRules: [
          {
            objectiveKey: 'listen-and-clarify',
            rule: 'The waiter confirms the original order, the wrong dish, the non-spicy request and the waiting time before proposing a solution.',
            required: true,
          },
          {
            objectiveKey: 'acknowledge-and-apologize',
            rule: 'The waiter acknowledges the frustration and apologises sincerely without blaming another team member.',
            required: true,
          },
          {
            objectiveKey: 'negotiate-and-notify',
            rule: 'The waiter offers a verified alternative within the time limit, corrects the bill, escalates any compensation to the supervisor and checks satisfaction afterwards.',
            required: true,
            verifiedFactKeys: [
              'pasta_estimate',
              'recovery_gesture',
              'billing_correction',
              'follow_up',
            ],
          },
          {
            objectiveKey: 'close-professionally',
            rule: 'The waiter thanks the guest and closes the recovery interaction naturally.',
            required: true,
            closing: true,
          },
        ],
        expectedOutcome: {
          kind: 'complaint-resolved',
          requirements: [
            'One Mushroom Pasta prepared without chilli or spicy seasoning',
            'Verified estimate of eight to ten minutes communicated without an exact-time guarantee',
            'One complimentary unsweetened iced tea with light ice, authorised by the supervisor',
            'Incorrect salmon and cancelled chicken removed from the bill',
            'Bill prepared in advance as requested',
            'Order monitored, kitchen informed and satisfaction checked after service',
            'The source records this as resolved in the reference path; an unresolved outcome remains valid',
          ],
        },
      },
      activity: {
        questions: [
          {
            sourceKey: 'U5-C1-01',
            questionType: 'true_false',
            questionText:
              'Michael received Pan-Seared Salmon instead of his original order.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-02',
            questionType: 'true_false',
            questionText:
              'Michael had already waited for fifteen minutes when he complained.',
            referenceAnswer: 'False — 35 minutes.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-03',
            questionType: 'true_false',
            questionText:
              'Michael accepted the Garden Salad as his final main course.',
            referenceAnswer: 'False — he accepted Mushroom Pasta.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-04',
            questionType: 'true_false',
            questionText:
              'The waiter guaranteed an exact serving time for the replacement.',
            referenceAnswer:
              'False — the waiter gave an estimate and promised updates.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-05',
            questionType: 'true_false',
            questionText:
              'The complimentary beverage required supervisor approval.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-06',
            questionType: 'short_answer',
            questionText:
              'What was Michael\u2019s original order, including his requested side dish?',
            referenceAnswer: 'Grilled Chicken with steamed rice.',
            expectedPoints: ['Grilled Chicken with steamed rice.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-07',
            questionType: 'short_answer',
            questionText:
              'Why did Michael reject the offer of freshly prepared Grilled Chicken?',
            referenceAnswer:
              'He had a business meeting in 20 minutes and the chicken would take 15–20 minutes.',
            expectedPoints: [
              'He had a business meeting in 20 minutes and the chicken would take 15–20 minutes.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-08',
            questionType: 'short_answer',
            questionText:
              'Why did Michael prefer something more substantial than a salad?',
            referenceAnswer:
              'He wanted a proper lunch and had not eaten since breakfast.',
            expectedPoints: [
              'He wanted a proper lunch and had not eaten since breakfast.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-09',
            questionType: 'short_answer',
            questionText:
              'What was the final replacement dish and how did Michael want it prepared?',
            referenceAnswer:
              'Mushroom Pasta without chilli or spicy seasoning.',
            expectedPoints: [
              'Mushroom Pasta without chilli or spicy seasoning.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-10',
            questionType: 'short_answer',
            questionText: 'Which two food items were removed from the bill?',
            referenceAnswer: 'The incorrect salmon and the cancelled chicken.',
            expectedPoints: ['The incorrect salmon and the cancelled chicken.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-11',
            questionType: 'sentence_completion',
            questionText:
              'The chef estimated that the Mushroom Pasta would take approximately ______ minutes.',
            referenceAnswer: '8–10 / eight to ten.',
            expectedPoints: ['8–10 / eight to ten'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-12',
            questionType: 'sentence_completion',
            questionText: 'The price of the Mushroom Pasta was IDR ______.',
            referenceAnswer: '85,000.',
            expectedPoints: ['85,000'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-13',
            questionType: 'sentence_completion',
            questionText:
              'Michael requested complimentary iced tea without ______ and with very little ice.',
            referenceAnswer: 'Sugar.',
            expectedPoints: ['sugar'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-14',
            questionType: 'sentence_completion',
            questionText:
              'Michael asked the waiter to prepare the ______ in advance so he could leave promptly.',
            referenceAnswer: 'Bill / check.',
            expectedPoints: ['bill / check'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-15',
            questionType: 'sentence_completion',
            questionText:
              'After the replacement arrived, Michael said that the pasta was quite good and arrived ______ than expected.',
            referenceAnswer: 'Much faster / faster.',
            expectedPoints: ['much faster / faster'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C1-16',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Michael said, \u201cThis is not what I ordered,\u201d how would you acknowledge the mistake and clarify his original order? Give your spoken response.',
            referenceAnswer:
              '\u201cI\u2019m sorry for the mistake, Sir. May I confirm that you ordered Grilled Chicken with steamed rice?\u201d',
            expectedPoints: [
              'A: sincere acknowledgment/apology',
              'B: clarifies original order',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C1-17',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the kitchen reported a new 20-minute delay for the pasta, what would you say to Michael and what action would you take?',
            referenceAnswer:
              '\u201cI\u2019m sorry, Sir. The kitchen has reported a delay. May I check a quicker alternative or arrange cancellation if you need to leave?\u201d',
            expectedPoints: [
              'A: promptly communicates the delay honestly',
              'B: offers a realistic verified alternative or cancellation',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C1-18',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Michael demanded a free main course before you had received approval, how would you respond?',
            referenceAnswer:
              '\u201cI understand your frustration. I\u2019m not authorized to approve a complimentary main course, but I\u2019ll discuss your request with my supervisor.\u201d',
            expectedPoints: [
              'A: acknowledges concern politely',
              'B: seeks approval without promising compensation',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C1-19',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the kitchen could not confirm that the pasta was non-spicy, how would you handle Michael\u2019s dietary request?',
            referenceAnswer:
              '\u201cI cannot confirm that it is non-spicy yet. I\u2019ll check with the chef and offer a verified suitable alternative before confirming your order.\u201d',
            expectedPoints: [
              'A: does not give unsupported assurances',
              'B: verifies or offers a confirmed suitable alternative',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C1-20',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the replacement meal had just been served, what would you say to check whether the complaint had been resolved?',
            referenceAnswer:
              '\u201cHow is your pasta, Sir? Is it prepared to your liking? Is there anything else I can assist you with?\u201d',
            expectedPoints: [
              'A: asks about replacement satisfaction',
              'B: invites further feedback or assistance',
            ],
            maxPoints: 2,
          },
        ],
      },
      vocabFocus: { references: vocabularyReferences },
    },
    {
      slug: 'disappointing-anniversary-dinner',
      sourceMetadata: {
        suggestedLevel: 'B2',
        suggestedDuration: '8–10 minutes',
      },
      title: 'A Disappointing Anniversary Dinner',
      summary:
        'Elizabeth Wilson reports cold salmon, dry chicken, delayed beverages and inattentive service during her wedding anniversary, then raises a walnut and almond allergy when dessert is offered.',
      objectives: [
        {
          key: 'listen-to-multiple-complaints',
          text: 'Identify and summarise four separate service failures before proposing a solution.',
        },
        {
          key: 'acknowledge-the-occasion',
          text: 'Acknowledge the anniversary and apologise sincerely for the ruined expectation.',
        },
        {
          key: 'resolve-within-authority',
          text: 'Negotiate replacements, escalate compensation to the supervisor and verify allergen precautions before dessert.',
        },
      ],
      context: {
        setting: 'Ocean View Restaurant',
        studentRole: 'Waiter / Waitress',
        brief:
          'Handle several complaints on a wedding anniversary, escalate compensation to the supervisor and verify allergen precautions before serving dessert.',
        facts: [
          {
            key: 'guest_party',
            description: 'Guest and table',
            value: 'Elizabeth Wilson, table 08, two guests',
          },
          {
            key: 'occasion',
            description: 'Occasion',
            value: 'Wedding anniversary',
          },
          {
            key: 'original_order',
            description: 'Order placed',
            value: 'Pan-Seared Salmon and Grilled Chicken',
          },
          {
            key: 'complaints',
            description: 'Service failures reported',
            value:
              'Cold salmon, dry chicken with too little sauce, beverages delayed almost twenty minutes, insufficient staff attention',
          },
          {
            key: 'replacement_estimates',
            description: 'Verified preparation estimates',
            value:
              'Fresh salmon approximately twelve to fifteen minutes; fresh chicken approximately fifteen to eighteen minutes; Mushroom Pasta approximately eight to ten minutes',
          },
          {
            key: 'pasta_modification',
            description: 'Verified pasta modification',
            value: 'Lighter cream sauce and extra mushrooms',
          },
          {
            key: 'coordination',
            description: 'Service requirement',
            value: 'Both replacement main courses served together',
          },
          {
            key: 'recovery_arrangement',
            description: 'Supervisor-authorised recovery',
            value:
              'Twenty percent discount on the final food subtotal and a complimentary anniversary dessert',
          },
          {
            key: 'billing_adjustment',
            description: 'Billing correction',
            value:
              'Original chicken removed and replaced by the Mushroom Pasta; one fresh salmon and one Mushroom Pasta charged, subject to the authorised discount; no duplicate charges',
          },
          {
            key: 'dietary_alert',
            description: 'Allergy reported before dessert',
            value:
              'Husband is allergic to walnuts and almonds and avoids desserts that may have been in contact with them',
          },
          {
            key: 'cake_verification',
            description: 'Verified cake information',
            value:
              'Prepared in an area that also handles walnuts and almonds; suitability cannot be confirmed',
          },
          {
            key: 'dessert_replacement',
            description: 'Verified alternative dessert',
            value:
              'Fresh fruit platter prepared with separate, cleaned equipment and verified ingredients; residual allergen risk remains',
          },
          {
            key: 'follow_up',
            description: 'Follow-up agreed with the guest',
            value:
              'Monitor the orders, check satisfaction after service and present the anniversary dessert',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      materials: materialDoc([
        heading(2, 'Complaint-handling checklist'),
        orderedList([
          'Let the guest describe every problem without interrupting.',
          'Clarify each complaint so you can address it properly.',
          'Apologise sincerely and acknowledge the occasion.',
          'Confirm preparation times with the kitchen before offering replacements.',
          'Coordinate both replacement dishes so they are served together.',
          'Ask the supervisor about discounts or complimentary items; never approve them yourself.',
          'Verify allergens before offering any dessert, and withhold unverified items.',
          'Summarise the agreed arrangement and follow up after service.',
        ]),
        heading(2, 'Useful language'),
        bulletList([
          'I\u2019m especially sorry to hear that this has happened on such an important occasion.',
          'I am not authorized to approve that level of discount independently. May I consult my supervisor on your behalf?',
          'May I summarize the arrangements we have agreed upon?',
        ]),
      ]),
      conversation: {
        initiator: 'ai',
        guestProfile: {
          name: 'Elizabeth Wilson',
          personality: ['disappointed', 'emotionally expressive', 'demanding'],
          preferences: [
            'a properly served salmon',
            'a memorable anniversary dinner',
            'attention from the staff',
          ],
          requirements: [
            'meaningful apology and compensation',
            'replacement dishes served together',
            'supervisor consultation',
            'no allergen risk at dessert: walnuts and almonds',
          ],
          brief:
            'Celebrating her wedding anniversary at table 08 with her husband. Reports cold salmon, dry chicken, delayed drinks and inattentive service. Rejects a second wait at first, requests compensation and the manager, then reveals her husband\u2019s walnut and almond allergy when dessert is offered. Accepts a verified fruit platter once the precautions are explained.',
        },
        studentRole: 'Waiter / Waitress',
        meaning:
          'Handle several complaints on a special occasion, restore confidence within professional authority and verify allergen precautions before serving dessert.',
        referenceDialogues: [
          {
            speaker: 'guest',
            text: 'Excuse me! We\u2019ve been trying to get someone\u2019s attention for quite a while. Could you please come over?',
          },
          {
            speaker: 'student',
            text: "Certainly, Madam. I'm sorry to have kept you waiting. How may I assist you?",
          },
          {
            speaker: 'guest',
            text: "To be honest, we're extremely disappointed with our experience here tonight.",
          },
          {
            speaker: 'student',
            text: "I'm very sorry to hear that, Madam. May I ask what has happened?",
          },
          {
            speaker: 'guest',
            text: 'Well, where should I begin? First, our drinks took almost twenty minutes to arrive. Then my salmon was served cold, and my husband\u2019s chicken is so dry that he can hardly enjoy it.',
          },
          {
            speaker: 'student',
            text: 'I sincerely apologize for these service issues. I understand how disappointing this must be for both of you.',
          },
          {
            speaker: 'guest',
            text: "And that's not all. We've been trying to call someone over, but nobody seemed to notice us.",
          },
          {
            speaker: 'student',
            text: "I'm sorry that you have not received the attention you deserve. Thank you for bringing these concerns to my attention.",
          },
          {
            speaker: 'guest',
            text: 'Tonight is actually our wedding anniversary. We were expecting something special, but this has been anything but special.',
          },
          {
            speaker: 'student',
            text: "I'm especially sorry to hear that this has happened on such an important occasion. I understand that you were expecting a memorable evening together.",
          },
          {
            speaker: 'guest',
            text: 'Exactly. We chose this restaurant because several friends recommended it. Honestly, I expected much better service.',
          },
          {
            speaker: 'student',
            text: 'I completely understand your disappointment. We have not delivered the standard of service you expected, and I sincerely apologize.',
          },
          {
            speaker: 'guest',
            text: 'So, what can you do about it?',
          },
          {
            speaker: 'student',
            text: 'Before arranging a solution, may I clarify a few details so that I can address each of your concerns properly?',
          },
          {
            speaker: 'guest',
            text: 'All right.',
          },
          {
            speaker: 'student',
            text: 'Regarding your salmon, was the entire dish cold, or were only the vegetables or sauce below your preferred temperature?',
          },
          {
            speaker: 'guest',
            text: "The salmon itself was cold. It wasn't just the vegetables.",
          },
          {
            speaker: 'student',
            text: 'I understand. And regarding your husband\u2019s chicken, was the main concern its texture and dryness?',
          },
          {
            speaker: 'guest',
            text: 'Yes. It was extremely dry, and there wasn\u2019t enough sauce to make it enjoyable.',
          },
          {
            speaker: 'student',
            text: 'Thank you for clarifying. May I also confirm that both beverages eventually arrived, although they were significantly delayed?',
          },
          {
            speaker: 'guest',
            text: 'Yes, but by the time they arrived, we were already frustrated.',
          },
          {
            speaker: 'student',
            text: 'I understand. Your concerns involve the food temperature, food quality, delayed beverage service, and insufficient staff attention. Have I understood everything correctly?',
          },
          {
            speaker: 'guest',
            text: "Yes, that's exactly what happened.",
          },
          {
            speaker: 'student',
            text: 'Thank you, Madam. With your permission, I would like to remove both dishes and arrange freshly prepared replacements for you.',
          },
          {
            speaker: 'guest',
            text: "Replace them? We've already waited so long. Why should we have to wait again because your restaurant made a mistake?",
          },
          {
            speaker: 'student',
            text: 'I understand your concern. Waiting again would certainly add to your inconvenience.',
          },
          {
            speaker: 'guest',
            text: 'Exactly. And how do I know that the replacement dishes will be any better?',
          },
          {
            speaker: 'student',
            text: 'That\u2019s a reasonable concern. I would personally communicate your feedback to our chef and request that the replacement dishes be checked before they are served.',
          },
          {
            speaker: 'guest',
            text: 'How long would that take?',
          },
          {
            speaker: 'student',
            text: 'I would prefer to confirm the preparation time with our chef rather than give you an inaccurate estimate. Please allow me a moment to check.',
          },
          {
            speaker: 'guest',
            text: 'All right.',
          },
          {
            speaker: 'student',
            text: 'Thank you for your patience. Our chef can prepare a fresh Pan-Seared Salmon in approximately twelve to fifteen minutes and a fresh Grilled Chicken in approximately fifteen to eighteen minutes.',
          },
          {
            speaker: 'guest',
            text: "Another eighteen minutes? That's quite a long time.",
          },
          {
            speaker: 'student',
            text: 'I understand. If you prefer not to wait for the chicken, I can offer an alternative with a shorter preparation time.',
          },
          {
            speaker: 'guest',
            text: 'What would you suggest?',
          },
          {
            speaker: 'student',
            text: 'Our Mushroom Pasta can be prepared in approximately eight to ten minutes. However, I would like to understand your husband\u2019s preferences before recommending it.',
          },
          {
            speaker: 'guest',
            text: "He likes mushrooms, but he's not particularly fond of rich cream sauces.",
          },
          {
            speaker: 'student',
            text: 'In that case, I can check whether our chef can prepare the pasta with a lighter cream sauce.',
          },
          {
            speaker: 'guest',
            text: 'That might be better. Could you also ask for extra mushrooms?',
          },
          {
            speaker: 'student',
            text: 'Certainly. The chef has confirmed that a lighter sauce and extra mushrooms can be arranged.',
          },
          {
            speaker: 'guest',
            text: 'And what about my salmon? I actually like salmon, provided that it\u2019s served properly.',
          },
          {
            speaker: 'student',
            text: 'Of course, Madam. We can prepare a fresh portion and ensure that the chef checks its quality and serving temperature before it leaves the kitchen.',
          },
          {
            speaker: 'guest',
            text: "All right. But I would like both main courses to arrive at the same time. We're supposed to be enjoying dinner together.",
          },
          {
            speaker: 'student',
            text: 'Absolutely. I will ask our kitchen to coordinate both dishes so that they can be served together. The current estimate is approximately twelve to fifteen minutes.',
          },
          {
            speaker: 'guest',
            text: "That's fine, but I still don't think we should have to pay the full amount after all these problems.",
          },
          {
            speaker: 'student',
            text: 'I understand why you feel that way. I would be happy to discuss an appropriate compensation arrangement with our restaurant supervisor.',
          },
          {
            speaker: 'guest',
            text: 'Would you be able to give us a fifty-percent discount?',
          },
          {
            speaker: 'student',
            text: 'I appreciate your suggestion, Madam. However, I am not authorized to approve that level of discount independently. May I consult my supervisor on your behalf?',
          },
          {
            speaker: 'guest',
            text: "Actually, I think I'd prefer to speak directly with your manager.",
          },
          {
            speaker: 'student',
            text: 'Certainly, Madam. I completely respect your request. I will arrange for our restaurant supervisor to speak with you.',
          },
          {
            speaker: 'guest',
            text: "Please make sure the supervisor knows everything that's happened. I don't want to explain the entire story again.",
          },
          {
            speaker: 'student',
            text: 'Of course. I will brief my supervisor regarding the delayed beverages, cold salmon, dry chicken, insufficient staff attention, and your anniversary celebration.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. At least someone is finally listening.',
          },
          {
            speaker: 'student',
            text: 'Thank you for giving us the opportunity to address your concerns. With your permission, may I arrange your replacement dishes while the supervisor comes to your table?',
          },
          {
            speaker: 'guest',
            text: "Yes, that's fine. Please go ahead.",
          },
          {
            speaker: 'student',
            text: 'Thank you for your patience, Madam. Following your discussion with our supervisor, I would like to confirm the arrangements we have agreed upon.',
          },
          {
            speaker: 'guest',
            text: 'Yes, the supervisor mentioned something about a discount and a complimentary dessert.',
          },
          {
            speaker: 'student',
            text: 'That\u2019s correct. Our supervisor has authorized a twenty-percent discount on your final food subtotal and a complimentary anniversary dessert for both of you.',
          },
          {
            speaker: 'guest',
            text: 'Is that twenty percent off the entire bill or just the food?',
          },
          {
            speaker: 'student',
            text: 'The discount applies to the food subtotal, Madam. Beverages and any applicable charges will be handled according to the restaurant\u2019s billing policy.',
          },
          {
            speaker: 'guest',
            text: "All right. And we won't be charged for the original chicken and salmon as well as their replacements, will we?",
          },
          {
            speaker: 'student',
            text: 'Certainly not. The original chicken will be removed from the order and replaced with the Mushroom Pasta. You will only be charged for one freshly prepared salmon and one Mushroom Pasta, subject to the authorized discount.',
          },
          {
            speaker: 'guest',
            text: "That's much clearer. Thank you. What kind of dessert will you be offering?",
          },
          {
            speaker: 'student',
            text: 'Our supervisor has authorized a complimentary chocolate cake to celebrate your anniversary. Before arranging it, may I check whether either of you has any food allergies or dietary restrictions?',
          },
          {
            speaker: 'guest',
            text: 'Actually, my husband has a nut allergy. Does the cake contain nuts?',
          },
          {
            speaker: 'student',
            text: 'Thank you for informing me. May I clarify which nuts he is allergic to, and whether peanuts are also a concern?',
          },
          {
            speaker: 'guest',
            text: "He's allergic to walnuts and almonds. He also avoids desserts that may have been in contact with those nuts.",
          },
          {
            speaker: 'student',
            text: "I understand. I will verify the cake's ingredients and preparation procedures with our chef before offering it to you.",
          },
          {
            speaker: 'guest',
            text: "Please do. We don't want another problem tonight.",
          },
          {
            speaker: 'student',
            text: 'Thank you for waiting. Our chef has confirmed that the cake is prepared in an area that also handles walnuts and almonds. We cannot confirm that it is suitable for your husband\u2019s allergy, so I would not recommend it for him.',
          },
          {
            speaker: 'guest',
            text: 'Is there another dessert option?',
          },
          {
            speaker: 'student',
            text: 'Our chef can offer a fresh fruit platter prepared using separate, cleaned equipment and verified ingredients. However, our kitchen handles allergens, so we cannot guarantee a completely allergen-free environment. The chef can discuss the precautions with you before you decide.',
          },
          {
            speaker: 'guest',
            text: "I appreciate your honesty. After checking with the chef, I think we'll go with the fruit platter if the arrangements are acceptable to my husband.",
          },
          {
            speaker: 'student',
            text: 'Certainly. I will arrange the consultation and keep the dessert order pending until your husband has confirmed his decision.',
          },
          {
            speaker: 'guest',
            text: "We've spoken with the chef. The fruit platter will be fine. Could you also make it look a little special for our anniversary?",
          },
          {
            speaker: 'student',
            text: 'Certainly, Madam. I will communicate your request to our kitchen and ensure that any decoration also follows the agreed allergen precautions.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. That would be lovely.',
          },
          {
            speaker: 'student',
            text: 'May I summarize our arrangements to ensure that everything is correct?',
          },
          {
            speaker: 'guest',
            text: 'Yes, please.',
          },
          {
            speaker: 'student',
            text: 'We will serve one freshly prepared Pan-Seared Salmon and one Mushroom Pasta with lighter cream sauce and extra mushrooms. Both dishes will be served together. You will receive a twenty-percent discount on the food subtotal and a complimentary fruit platter, prepared according to the allergen precautions discussed with our chef.',
          },
          {
            speaker: 'guest',
            text: "Yes, that's correct.",
          },
          {
            speaker: 'student',
            text: 'I sincerely apologize once again for your initial dining experience. I will personally monitor your orders and return to check your satisfaction.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. I hope the rest of the evening will be better.',
          },
          {
            speaker: 'student',
            text: 'Excuse me, Madam. May I check how you are enjoying your replacement dishes?',
          },
          {
            speaker: 'guest',
            text: 'Much better, thank you. The salmon is warm, and my husband really likes the pasta.',
          },
          {
            speaker: 'student',
            text: "I'm delighted to hear that. Is there anything else we could do to make your evening more enjoyable?",
          },
          {
            speaker: 'guest',
            text: 'No, everything seems fine now. I appreciate the effort you\u2019ve made to resolve our complaints.',
          },
          {
            speaker: 'student',
            text: 'Thank you for your kind words and for giving us the opportunity to improve your experience.',
          },
          {
            speaker: 'guest',
            text: 'Oh, this is lovely! Thank you for making the fruit platter look so special.',
          },
          {
            speaker: 'student',
            text: 'It\u2019s our pleasure, Madam. On behalf of Ocean View Restaurant, we wish you both a very happy wedding anniversary.',
          },
          {
            speaker: 'guest',
            text: "Thank you. The evening certainly didn't start well, but you've managed to turn it around.",
          },
          {
            speaker: 'student',
            text: 'We\u2019re very pleased to hear that. Thank you for your understanding and valuable feedback. We hope the rest of your evening will be memorable for the right reasons.',
          },
          {
            speaker: 'guest',
            text: "Thank you. You've been very professional.",
          },
          {
            speaker: 'student',
            text: "You're most welcome, Madam. Please enjoy the rest of your evening.",
          },
        ],
        rules: [
          {
            key: 'stay-in-role',
            text: 'Speak only as the waiter or waitress; two guests are dining at table 08 on their wedding anniversary.',
          },
          {
            key: 'follow-learn',
            text: 'Work through Listen, Empathy, Apologize, Resolve, Notify; summarise all four complaints before proposing a solution.',
          },
          {
            key: 'no-blaming-others',
            text: 'Apologise sincerely and take responsibility; never blame the kitchen, another colleague or the guests.',
          },
          {
            key: 'stay-within-authority',
            text: 'Do not approve discounts or complimentary items independently; escalate compensation to the supervisor.',
          },
          {
            key: 'honour-escalation-request',
            text: 'Arrange the requested supervisor conversation and brief the supervisor so the guest does not repeat the whole story.',
          },
          {
            key: 'verify-every-estimate',
            text: 'Give only the verified kitchen estimates and coordinate both replacement dishes to be served together.',
          },
          {
            key: 'never-guarantee-zero-allergen-risk',
            text: 'Verify dessert ingredients and preparation; withhold an unverified item and state the residual allergen risk honestly.',
          },
          {
            key: 'recap-and-follow-up',
            text: 'Recap the agreed arrangement, then check satisfaction after the replacements and dessert are served.',
          },
        ],
        // DERIVED from the complaint report and reference dialogue; the source
        // has no developer-format prompt. Requires academic validation.
        simulationFacts: [
          {
            key: 'guest_identity',
            description: 'Guest and table',
            value: 'Elizabeth Wilson, table 08, two guests',
          },
          {
            key: 'occasion',
            description: 'Occasion',
            value: 'Wedding anniversary',
          },
          {
            key: 'original_order',
            description: 'Order placed',
            value: 'Pan-Seared Salmon and Grilled Chicken',
          },
          {
            key: 'complaints',
            description: 'Reported failures',
            value:
              'Cold salmon, dry chicken, beverages delayed almost twenty minutes, insufficient staff attention',
          },
          {
            key: 'salmon_estimate',
            description: 'Verified estimate for fresh salmon',
            value: 'Approximately twelve to fifteen minutes',
          },
          {
            key: 'chicken_estimate',
            description: 'Verified estimate for fresh chicken',
            value: 'Approximately fifteen to eighteen minutes',
          },
          {
            key: 'pasta_estimate',
            description: 'Verified estimate for Mushroom Pasta',
            value: 'Approximately eight to ten minutes',
          },
          {
            key: 'pasta_modification',
            description: 'Verified pasta modification',
            value: 'Lighter cream sauce with extra mushrooms',
          },
          {
            key: 'recovery_arrangement',
            description: 'Supervisor-authorised recovery',
            value:
              'Twenty percent discount on the final food subtotal and a complimentary anniversary dessert',
          },
          {
            key: 'billing_adjustment',
            description: 'Billing correction',
            value:
              'Original chicken removed and replaced by the Mushroom Pasta; one salmon and one pasta charged, subject to the discount; no duplicate charges',
          },
          {
            key: 'dietary_alert',
            description: 'Allergy reported',
            value:
              'Husband allergic to walnuts and almonds; avoids desserts that may have been in contact with them',
          },
          {
            key: 'cake_verification',
            description: 'Verified cake information',
            value:
              'Prepared in an area that also handles walnuts and almonds; suitability cannot be confirmed',
          },
          {
            key: 'fruit_platter_verification',
            description: 'Verified fruit-platter preparation',
            value:
              'Prepared with separate, cleaned equipment and verified ingredients; the kitchen handles allergens, so no guarantee of an allergen-free environment',
          },
          {
            key: 'follow_up',
            description: 'Follow-up action',
            value:
              'Monitor both orders, check satisfaction after service and serve the anniversary dessert',
          },
          {
            key: 'replacements_served_together',
            description: 'Replacement service coordination',
            value:
              'Both replacement main courses are served together in approximately twelve to fifteen minutes',
          },
          {
            key: 'dessert_served',
            description: 'Anniversary dessert service',
            value:
              'The authorised complimentary anniversary fruit platter is served with the stated allergy precautions',
          },
        ],
        simulationEvents: [
          {
            key: 'kitchen-consultation-timing',
            trigger:
              'The waiter asks the kitchen for the replacement preparation times',
            outcomes: [
              {
                key: 'estimates-confirmed',
                description:
                  'The chef confirms approximately twelve to fifteen minutes for the salmon and fifteen to eighteen minutes for the chicken',
                factKeys: ['salmon_estimate', 'chicken_estimate'],
              },
              {
                key: 'pasta-alternative-confirmed',
                description:
                  'The chef confirms the Mushroom Pasta can be prepared in approximately eight to ten minutes',
                factKeys: ['pasta_estimate'],
              },
            ],
          },
          {
            key: 'kitchen-confirms-modifications',
            trigger:
              'The waiter asks whether the pasta can be prepared with a lighter sauce and extra mushrooms',
            outcomes: [
              {
                key: 'pasta-modification-confirmed',
                description:
                  'The chef confirms a lighter cream sauce and extra mushrooms',
                factKeys: ['pasta_modification'],
              },
            ],
          },
          {
            key: 'supervisor-recovery-arrangement',
            trigger:
              'The supervisor speaks with the guest and authorises a recovery arrangement',
            outcomes: [
              {
                key: 'discount-and-dessert-authorised',
                description:
                  'The supervisor authorises a twenty percent discount on the food subtotal and a complimentary anniversary dessert',
                factKeys: ['recovery_arrangement'],
              },
            ],
          },
          {
            key: 'allergen-verification-cake',
            trigger:
              'The waiter verifies the complimentary cake against the reported nut allergy',
            outcomes: [
              {
                key: 'cake-not-recommended',
                description:
                  'The cake is prepared in an area that handles walnuts and almonds, so it is not recommended for the husband',
                factKeys: ['cake_verification', 'dietary_alert'],
              },
            ],
          },
          {
            key: 'chef-consultation-dessert',
            trigger:
              'The waiter arranges chef consultation about an alternative dessert',
            requiresEventKeys: ['allergen-verification-cake'],
            outcomes: [
              {
                key: 'fruit-platter-precautions-explained',
                description:
                  'The chef explains the fruit-platter precautions and the residual allergen risk; the guest accepts once her husband confirms',
                factKeys: ['fruit_platter_verification'],
              },
            ],
          },
          {
            key: 'replacements-served',
            trigger: 'Time transition: both replacement dishes are served',
            requiresEventKeys: [
              'kitchen-consultation-timing',
              'kitchen-confirms-modifications',
            ],
            outcomes: [
              {
                key: 'satisfaction-check',
                description:
                  'The waiter serves both replacements together, checks satisfaction; the salmon is warm and the pasta is well received',
                factKeys: ['follow_up', 'replacements_served_together'],
              },
            ],
          },
          {
            key: 'dessert-served',
            trigger: 'The complimentary anniversary fruit platter is served',
            requiresEventKeys: ['chef-consultation-dessert'],
            outcomes: [
              {
                key: 'anniversary-greeting',
                description:
                  'The waiter presents the decorated fruit platter and wishes the couple a happy anniversary',
                factKeys: ['fruit_platter_verification', 'dessert_served'],
              },
            ],
          },
        ],
        // DERIVED from the reference dialogue's own repair moments; the source
        // supplies no adaptive prompt table for Unit 5.
        adaptivePrompts: [
          {
            triggerKey: 'empathy-missing',
            utterance:
              'You keep apologising, but do you understand why we are upset?',
            competence: 'Empathy',
          },
          {
            triggerKey: 'unauthorised-discount',
            utterance: 'Can you give us fifty percent off right now?',
            competence: 'Escalating without unauthorised promises',
          },
          {
            triggerKey: 'complaint-summary-incomplete',
            utterance: 'You forgot that our drinks took twenty minutes.',
            competence: 'Summarising every concern',
          },
          {
            triggerKey: 'unverified-dessert',
            utterance: 'Are you sure this dessert is safe for my husband?',
            competence: 'Allergen verification',
          },
          {
            triggerKey: 'service-not-coordinated',
            utterance: 'I asked for both dishes to arrive together.',
            competence: 'Coordinating service',
          },
          {
            triggerKey: 'follow-up-missing',
            utterance:
              'Nobody has checked whether the replacements are acceptable.',
            competence: 'Follow-up action',
          },
        ],
        // DERIVED: one rule per LEARN stage, restricted to this scenario's
        // evidence. Requires academic validation before assessment use.
        objectiveRules: [
          {
            objectiveKey: 'listen-to-multiple-complaints',
            rule: 'The waiter identifies and summarises all four failures (cold salmon, dry chicken, delayed beverages, insufficient attention) before proposing a solution.',
            required: true,
          },
          {
            objectiveKey: 'acknowledge-the-occasion',
            rule: 'The waiter acknowledges the anniversary and apologises sincerely without blaming others.',
            required: true,
          },
          {
            objectiveKey: 'resolve-within-authority',
            rule: 'The waiter arranges verified replacements served together, escalates compensation to the supervisor and withholds an unverified dessert while explaining the residual allergen risk.',
            required: true,
            verifiedFactKeys: [
              'salmon_estimate',
              'chicken_estimate',
              'pasta_estimate',
              'pasta_modification',
              'recovery_arrangement',
              'cake_verification',
              'dietary_alert',
              'fruit_platter_verification',
              'follow_up',
              'replacements_served_together',
              'dessert_served',
            ],
          },
          {
            objectiveKey: 'close-professionally',
            rule: 'The waiter thanks the guests and closes the recovery interaction naturally.',
            required: true,
            closing: true,
          },
        ],
        expectedOutcome: {
          kind: 'complaint-resolved',
          requirements: [
            'One freshly prepared Pan-Seared Salmon',
            'One Mushroom Pasta with lighter cream sauce and extra mushrooms',
            'Both replacement main courses served together in approximately twelve to fifteen minutes',
            'Twenty percent discount on the food subtotal and a complimentary anniversary fruit platter, both authorised by the supervisor',
            'Original chicken removed; no duplicate charges',
            'Walnut and almond allergy verified with the chef; chocolate cake withheld, fruit platter served under stated precautions',
            'Orders monitored and satisfaction checked after service',
            'The source records this as resolved in the reference path; an unresolved outcome remains valid',
          ],
        },
      },
      activity: {
        questions: [
          {
            sourceKey: 'U5-C2-01',
            questionType: 'true_false',
            questionText:
              'Elizabeth and her husband were celebrating their wedding anniversary.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-02',
            questionType: 'true_false',
            questionText: 'The couple\u2019s beverages never arrived.',
            referenceAnswer: 'False — they arrived after almost 20 minutes.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-03',
            questionType: 'true_false',
            questionText:
              'Elizabeth wanted the two replacement main courses served at different times.',
            referenceAnswer: 'False — she wanted them served together.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-04',
            questionType: 'true_false',
            questionText:
              'The supervisor approved a 50% discount on the entire bill.',
            referenceAnswer: 'False — 20% on the final food subtotal.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-05',
            questionType: 'true_false',
            questionText:
              'The waiter kept the dessert order pending until Elizabeth\u2019s husband confirmed his decision after consultation.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-06',
            questionType: 'short_answer',
            questionText: 'What four service problems did Elizabeth report?',
            referenceAnswer:
              'Cold salmon, dry chicken, delayed beverages and insufficient staff attention.',
            expectedPoints: [
              'Cold salmon, dry chicken, delayed beverages and insufficient staff attention.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-07',
            questionType: 'short_answer',
            questionText:
              'Why did Elizabeth initially reject the offer of replacement dishes?',
            referenceAnswer:
              'They had already waited a long time and did not want another delay.',
            expectedPoints: [
              'They had already waited a long time and did not want another delay.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-08',
            questionType: 'short_answer',
            questionText:
              'What two modifications did Elizabeth request for her husband\u2019s Mushroom Pasta?',
            referenceAnswer: 'Lighter cream sauce and extra mushrooms.',
            expectedPoints: ['Lighter cream sauce and extra mushrooms.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-09',
            questionType: 'short_answer',
            questionText:
              'Which two nuts was Elizabeth\u2019s husband allergic to?',
            referenceAnswer: 'Walnuts and almonds.',
            expectedPoints: ['Walnuts and almonds.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-10',
            questionType: 'short_answer',
            questionText:
              'Why did the waiter advise against the complimentary chocolate cake?',
            referenceAnswer:
              'It was prepared in an area handling walnuts and almonds, so suitability could not be confirmed due to cross-contact risk.',
            expectedPoints: [
              'It was prepared in an area handling walnuts and almonds, so suitability could not be confirmed due to cross-contact risk.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-11',
            questionType: 'sentence_completion',
            questionText:
              'The couple\u2019s replacement main courses were estimated to be served together in ______ minutes.',
            referenceAnswer: '12–15 / twelve to fifteen.',
            expectedPoints: ['12–15 / twelve to fifteen'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-12',
            questionType: 'sentence_completion',
            questionText:
              'Elizabeth asked to speak directly with the ______ after requesting compensation.',
            referenceAnswer: 'Manager (accept supervisor).',
            expectedPoints: ['manager / supervisor'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-13',
            questionType: 'sentence_completion',
            questionText:
              'The authorized discount applied to the final food ______, not the entire bill.',
            referenceAnswer: 'Subtotal.',
            expectedPoints: ['subtotal'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-14',
            questionType: 'sentence_completion',
            questionText:
              'The complimentary anniversary dessert finally accepted was a fresh ______.',
            referenceAnswer: 'Fruit platter.',
            expectedPoints: ['fruit platter'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-15',
            questionType: 'sentence_completion',
            questionText:
              'After tasting her replacement dish, Elizabeth reported that the salmon was ______.',
            referenceAnswer: 'Warm.',
            expectedPoints: ['warm'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U5-C2-16',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Elizabeth complained about four service failures at once, how would you summarize her concerns and show empathy? Give your spoken response.',
            referenceAnswer:
              '\u201cI\u2019m sorry this has affected your anniversary. I understand your salmon was cold, the chicken was dry, your drinks were delayed and you struggled to get our attention.\u201d',
            expectedPoints: [
              'A: empathetic acknowledgment',
              'B: accurately summarizes all four concerns',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C2-17',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Elizabeth insisted on a 50% discount that you were not authorized to approve, what would you say?',
            referenceAnswer:
              '\u201cI understand your disappointment. I cannot approve that discount myself, but I\u2019ll arrange for our supervisor to review your request.\u201d',
            expectedPoints: [
              'A: acknowledges concern respectfully',
              'B: escalates without unauthorized promises',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C2-18',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the kitchen could not verify whether the fruit platter had been exposed to walnuts or almonds, what would you do before serving dessert?',
            referenceAnswer:
              '\u201cI cannot confirm that this dessert is suitable. I will hold it, consult our chef about ingredients and cross-contact, and offer a verified option only if appropriate; otherwise we should omit dessert.\u201d',
            expectedPoints: [
              'A: withholds unverified dessert/no safety guarantee',
              'B: verifies with chef or declines service if risk cannot be addressed',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C2-19',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the salmon was ready but the pasta needed another ten minutes, how would you respect the couple\u2019s request to eat together?',
            referenceAnswer:
              '\u201cI\u2019m sorry for the delay. I\u2019ll check with the chef how we can coordinate both dishes and maintain their quality, then update you and confirm your preference.\u201d',
            expectedPoints: [
              'A: checks coordinated service with kitchen',
              'B: informs guest and agrees on a realistic arrangement',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U5-C2-20',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Elizabeth requested a supervisor without wanting to repeat her complaint, how would you arrange the handover?',
            referenceAnswer:
              '\u201cCertainly, Madam. I\u2019ll brief my supervisor on the cold salmon, dry chicken, delayed drinks, lack of attention and your anniversary, then arrange for them to speak with you.\u201d',
            expectedPoints: [
              'A: arranges escalation respectfully',
              'B: briefs supervisor on relevant complaints and occasion',
            ],
            maxPoints: 2,
          },
        ],
      },
      vocabFocus: { references: vocabularyReferences },
    },
  ],
};
