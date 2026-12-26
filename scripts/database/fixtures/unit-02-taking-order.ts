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
 * Unit 2 — Menu Talk and Order Taking.
 *
 * Transcribed from the client-supplied sources:
 * - learning content: `iSERVE_UNIT 2 TAKING ORDER.docx`
 *   (https://docs.google.com/document/d/1TL_dep3ygL80fX2Kp7QFxrwvet8iVbKO/edit)
 * - Catch the Point bank: `CATCH THE POINT — Unit 2`
 *   (https://docs.google.com/document/d/1eDDnog45TGMvm4WbJF2-zbwQUnWfWOu7/edit)
 *
 * Source-faithful but NOT researcher-approved. Prices, beverage availability,
 * substitutions, additional charges, kitchen verification results and timings
 * that the source marks as fictional simulation data stay labelled as such.
 *
 * The source's "Virtual Guest" system prompt is mapped onto the supported
 * `SeedConversation` fields (`rules`, `guestProfile`, `adaptivePrompts`,
 * `objectiveRules`, `expectedOutcome`); no second prompt-assembly architecture
 * is introduced here.
 */

export const UNIT_TWO_MENU: ReadonlyArray<{
  item: string;
  description: string;
  priceIdr: string;
}> = [
  {
    item: 'Garden Salad',
    description: 'Lettuce, tomato, cucumber, carrots; lemon dressing',
    priceIdr: '55,000',
  },
  {
    item: 'Pumpkin Soup',
    description: 'Creamy soup, onion, garlic, vegetable stock',
    priceIdr: '50,000',
  },
  {
    item: 'Grilled Chicken',
    description: 'Herb-grilled chicken breast, mashed potatoes, vegetables',
    priceIdr: '95,000',
  },
  {
    item: 'Pan-Seared Salmon',
    description: 'Salmon, lemon butter sauce, steamed vegetables',
    priceIdr: '125,000',
  },
  {
    item: 'Mushroom Pasta',
    description: 'Mushrooms, garlic, cream sauce, parmesan',
    priceIdr: '85,000',
  },
  {
    item: 'Balinese Grilled Fish',
    description: 'Balinese spices, steamed rice, sambal matah',
    priceIdr: '110,000',
  },
];

/**
 * The source supplies no Indonesian meanings for this unit, so every
 * `meaningInIndonesian` stays `null` instead of inventing an approved
 * translation.
 */
export const UNIT_TWO_VOCABULARY: readonly SeedVocabularyItem[] = [
  { english: 'Recommend', meaningInIndonesian: null },
  { english: 'Ingredients', meaningInIndonesian: null },
  { english: 'Preparation method', meaningInIndonesian: null },
  { english: 'Dietary requirement', meaningInIndonesian: null },
  { english: 'Food allergy', meaningInIndonesian: null },
  { english: 'Cross-contact', meaningInIndonesian: null },
  { english: 'Allergen', meaningInIndonesian: null },
  { english: 'Preference', meaningInIndonesian: null },
  { english: 'Substitution', meaningInIndonesian: null },
  { english: 'Modification', meaningInIndonesian: null },
  { english: 'Additional charge', meaningInIndonesian: null },
  { english: 'Special request', meaningInIndonesian: null },
  { english: 'Clarify', meaningInIndonesian: null },
  { english: 'Verify', meaningInIndonesian: null },
  { english: 'Confirm', meaningInIndonesian: null },
  { english: 'Alternative', meaningInIndonesian: null },
  { english: 'Order ticket', meaningInIndonesian: null },
  { english: 'Serving sequence', meaningInIndonesian: null },
  { english: 'Estimated preparation time', meaningInIndonesian: null },
  { english: 'Final order', meaningInIndonesian: null },
];

/**
 * One canonical pool per Unit. The configuration model is scenario-scoped, so
 * both scenarios reference the same array instead of keeping an independently
 * edited copy.
 */
const vocabularyReferences: NonNullable<
  SeedUnit['scenarios'][number]['vocabFocus']
>['references'] = [
  { referenceText: 'Recommend', textKind: 'word' },
  { referenceText: 'Ingredients', textKind: 'word' },
  { referenceText: 'Preparation method', textKind: 'phrase' },
  { referenceText: 'Dietary requirement', textKind: 'phrase' },
  { referenceText: 'Food allergy', textKind: 'phrase' },
  { referenceText: 'Cross-contact', textKind: 'word' },
  { referenceText: 'Allergen', textKind: 'word' },
  { referenceText: 'Preference', textKind: 'word' },
  { referenceText: 'Substitution', textKind: 'word' },
  { referenceText: 'Modification', textKind: 'word' },
  { referenceText: 'Additional charge', textKind: 'phrase' },
  { referenceText: 'Special request', textKind: 'phrase' },
  { referenceText: 'Clarify', textKind: 'word' },
  { referenceText: 'Verify', textKind: 'word' },
  { referenceText: 'Confirm', textKind: 'word' },
  { referenceText: 'Alternative', textKind: 'word' },
  { referenceText: 'Order ticket', textKind: 'phrase' },
  { referenceText: 'Serving sequence', textKind: 'phrase' },
  { referenceText: 'Estimated preparation time', textKind: 'phrase' },
  { referenceText: 'Final order', textKind: 'phrase' },
  // Waiter sentences taken verbatim from this unit's materials.
  ...[
    'May I assist you with the menu?',
    'May I know what kind of food you usually enjoy?',
    'If you prefer something light, may I recommend our Garden Salad or Grilled Chicken?',
    'May I clarify whether you have a milk allergy, lactose intolerance, or simply prefer to avoid dairy products?',
    'I will make a note of that and verify the ingredients with our kitchen before confirming your order.',
    'I will check the marinade with our chef and ask whether the chicken can be prepared without chilli.',
    'Would you prefer steamed rice instead, subject to confirmation from our kitchen?',
    'I will check whether the substitution and additional vegetables are available and whether there is an additional charge.',
    'Our Grilled Chicken is a chicken breast grilled with herbs and served with mashed potatoes and vegetables.',
    'May I repeat your order to ensure everything is correct?',
  ].map((referenceText) => ({
    referenceText,
    textKind: 'sentence' as const,
  })),
];

const UNIT_MATERIALS = materialDoc([
  heading(2, 'Ocean View Restaurant menu'),
  paragraph(
    'The menu below is the shared reference for both Unit 2 scenarios. Beverage availability, substitutions, additional charges, kitchen verification results and preparation timings are fictional simulation data, not confirmed restaurant facts.',
  ),
  table(
    ['Menu item', 'Description', 'Price (IDR)'],
    UNIT_TWO_MENU.map((entry) => [
      entry.item,
      entry.description,
      entry.priceIdr,
    ]),
  ),
  heading(2, 'Vocabulary focus'),
  paragraph(
    'Use this vocabulary while taking an order. The client has not supplied Indonesian meanings for this unit, so the list keeps the English source wording only.',
  ),
  orderedList(UNIT_TWO_VOCABULARY.map((entry) => entry.english)),
  heading(2, 'Taking an order responsibly'),
  bulletList([
    'Ask about preferences, budget and dietary requirements before recommending a dish.',
    'Explain ingredients and preparation honestly; never guess an allergen answer.',
    'Verify substitutions, additional charges and kitchen results before promising them.',
    'Repeat the order, including changes, cancellations and serving sequence, before it goes to the kitchen.',
  ]),
]);

export const UNIT_TWO: SeedUnit = {
  slug: 'menu-talk-and-order-taking',
  title: 'Menu Talk and Order Taking',
  summary:
    'Recommend dishes from the Ocean View Restaurant menu, verify dietary requirements with the kitchen, manage order changes and confirm an accurate final order.',
  objectives: [
    {
      key: 'identify-guest-needs',
      text: 'Identify the guest\u2019s preferences, budget and dietary requirements before recommending a dish.',
    },
    {
      key: 'explain-and-recommend',
      text: 'Explain menu items and recommend suitable options within the guest\u2019s stated constraints.',
    },
    {
      key: 'verify-with-kitchen',
      text: 'Verify ingredients, preparation methods and additional charges before confirming a request.',
    },
    {
      key: 'confirm-final-order',
      text: 'Manage changes and cancellations, then recap and confirm the final order.',
    },
  ],
  materials: UNIT_MATERIALS,
  scenarios: [
    {
      slug: 'indecisive-guest-dietary-requirements',
      sourceMetadata: {
        suggestedLevel: 'B1',
        suggestedDuration: '5–8 minutes',
      },
      title: 'The Indecisive Guest with Special Dietary Requirements',
      summary:
        'Sarah Johnson, a first-time guest at table 05, prefers chicken and vegetables, avoids dairy and spicy food, and wants a main course around IDR 100,000.',
      objectives: [
        {
          key: 'identify-sarah-preferences',
          text: 'Identify the guest\u2019s preference for chicken and vegetables, her budget and her lactose intolerance.',
        },
        {
          key: 'recommend-within-budget',
          text: 'Recommend a suitable main course within her budget and explain why alternatives do not suit her.',
        },
        {
          key: 'verify-and-recap',
          text: 'Verify dairy-free and non-spicy preparation with the kitchen, manage the drink change and recap the order.',
        },
      ],
      context: {
        setting: 'Ocean View Restaurant',
        studentRole: 'Waiter / Waitress',
        brief:
          'Identify the guest\u2019s preferences, explain dishes, recommend suitable options, verify dietary requirements, manage changes and confirm the order.',
        facts: [
          {
            key: 'guest_table',
            description: 'Table assigned to the guest',
            value: 'Table 05, one guest, Sarah Johnson',
          },
          {
            key: 'main_course_budget',
            description: 'Guest\u2019s main-course budget',
            value: 'Around IDR 100,000',
          },
          {
            key: 'dietary_requirement',
            description: 'Guest dietary requirement',
            value:
              'Lactose intolerance, not a milk allergy; avoids butter and cream altogether',
          },
          {
            key: 'spice_tolerance',
            description: 'Guest tolerance for spicy food',
            value:
              'Cannot tolerate spicy food; asks for no chilli or spicy seasoning',
          },
          {
            key: 'food_preferences',
            description: 'Guest food preferences',
            value:
              'Usually enjoys chicken and vegetables; does not want anything too heavy',
          },
          {
            key: 'menu_prices',
            description: 'Menu prices quoted to the guest',
            value:
              'Grilled Chicken 95,000; Balinese Grilled Fish 110,000; Garden Salad 55,000; Pumpkin Soup 50,000',
          },
          {
            key: 'kitchen_verification',
            description: 'Verified kitchen result for the main course',
            value:
              'Chicken can be prepared without dairy products or chilli; mashed potatoes replaced with steamed rice at no additional charge; extra vegetables cost IDR 10,000',
          },
          {
            key: 'salad_dressing',
            description: 'Verified dressing information',
            value: 'The lemon dressing contains no dairy ingredients',
          },
          {
            key: 'pumpkin_soup',
            description: 'Verified soup information',
            value: 'Prepared with dairy cream',
          },
          {
            key: 'vegetable_preparation',
            description: 'Verified vegetable preparation',
            value: 'The vegetables can be prepared without butter',
          },
          {
            key: 'beverages',
            description: 'Non-alcoholic beverages available',
            value: 'Fresh orange juice, iced tea, mineral water',
          },
          {
            key: 'serving_sequence',
            description: 'Requested serving sequence',
            value: 'Salad first, then the main course',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      materials: materialDoc([
        heading(2, 'Order-taking checklist'),
        orderedList([
          'Greet the guest and ask what kind of food she usually enjoys.',
          'Ask whether she has an allergy, an intolerance or a preference before recommending.',
          'Quote the menu price before the guest commits to a dish.',
          'Verify dairy, chilli and substitution questions with the kitchen; never guess.',
          'Offer the regular vegetable portion once the additional charge is known.',
          'Repeat the order, including the drink change and the serving sequence.',
        ]),
        heading(2, 'Useful language'),
        bulletList([
          'May I clarify whether you have a milk allergy, lactose intolerance, or simply prefer to avoid dairy products?',
          'I will check the marinade with our chef and ask whether the chicken can be prepared without chilli.',
          'May I repeat your order to ensure everything is correct?',
        ]),
      ]),
      conversation: {
        initiator: 'student',
        guestProfile: {
          name: 'Sarah Johnson',
          personality: ['friendly', 'curious', 'indecisive'],
          preferences: [
            'chicken and vegetables',
            'light dishes rather than anything too heavy',
            'mild flavours',
            'mineral water at room temperature',
          ],
          requirements: [
            'lactose intolerance: avoid butter and cream',
            'no spicy food',
            'main course around IDR 100,000',
            'salad served before the main course',
          ],
          brief:
            'First visit to Ocean View Restaurant, dining alone at table 05. Wants a light chicken or vegetable dish without dairy or chilli, expects to spend around IDR 100,000 on the main course, and changes her mind about drinks. Reveals preferences gradually and asks for verification before agreeing.',
        },
        studentRole: 'Waiter / Waitress',
        meaning:
          'Identify the guest\u2019s preferences and dietary requirements, recommend suitable dishes, manage the order changes and confirm an accurate final order.',
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good evening, Madam. Welcome to Ocean View Restaurant. May I assist you with the menu?',
          },
          {
            speaker: 'guest',
            text: 'Good evening. Yes, please. This is my first time here, and I\u2019m not quite sure what to order.',
          },
          {
            speaker: 'student',
            text: 'Certainly, Madam. May I know what kind of food you usually enjoy?',
          },
          {
            speaker: 'guest',
            text: "I usually enjoy chicken and vegetables, but I don't really feel like having anything too heavy tonight. What would you recommend?",
          },
          {
            speaker: 'student',
            text: 'If you prefer something light, may I recommend our Garden Salad or Grilled Chicken? Both include fresh vegetables.',
          },
          {
            speaker: 'guest',
            text: "What's in the Garden Salad?",
          },
          {
            speaker: 'student',
            text: 'Our Garden Salad consists of lettuce, tomatoes, cucumber and carrots, served with lemon dressing.',
          },
          {
            speaker: 'guest',
            text: 'That sounds refreshing. Is the dressing creamy?',
          },
          {
            speaker: 'student',
            text: 'It is described as a lemon dressing. However, if you are concerned about any particular ingredient, I would be happy to check with our kitchen.',
          },
          {
            speaker: 'guest',
            text: "Actually, I'm trying to avoid dairy products. Cream and butter sometimes upset my stomach.",
          },
          {
            speaker: 'student',
            text: 'Thank you for letting me know. May I clarify whether you have a milk allergy, lactose intolerance, or simply prefer to avoid dairy products?',
          },
          {
            speaker: 'guest',
            text: "I'm lactose intolerant. It's not a milk allergy, but I'd rather avoid butter and cream altogether.",
          },
          {
            speaker: 'student',
            text: 'Certainly. I will make a note of that and verify the ingredients with our kitchen before confirming your order.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. Now, could you tell me a little more about the Grilled Chicken?',
          },
          {
            speaker: 'student',
            text: 'Our Grilled Chicken is a chicken breast grilled with herbs and served with mashed potatoes and vegetables. It costs ninety-five thousand rupiah.',
          },
          {
            speaker: 'guest',
            text: "Does the chicken have a spicy marinade? I can't really tolerate spicy food.",
          },
          {
            speaker: 'student',
            text: 'I will check the marinade with our chef and ask whether the chicken can be prepared without chilli or spicy seasoning.',
          },
          {
            speaker: 'guest',
            text: 'And what about the mashed potatoes? I assume they contain butter or milk.',
          },
          {
            speaker: 'student',
            text: 'They may contain dairy products. Would you prefer steamed rice instead, subject to confirmation from our kitchen?',
          },
          {
            speaker: 'guest',
            text: 'Yes, that would be much better. Can I also have extra vegetables?',
          },
          {
            speaker: 'student',
            text: 'Certainly. I will check whether the substitution and additional vegetables are available and whether there is an additional charge.',
          },
          {
            speaker: 'guest',
            text: "That would be great. Actually, I noticed today's special. What is Balinese Grilled Fish?",
          },
          {
            speaker: 'student',
            text: "Today's special is fresh fish grilled with traditional Balinese spices, served with steamed rice and sambal matah.",
          },
          {
            speaker: 'guest',
            text: 'What exactly is sambal matah?',
          },
          {
            speaker: 'student',
            text: 'It is a traditional Balinese raw chilli condiment, commonly prepared with shallots, chillies and aromatic ingredients. It can be quite spicy.',
          },
          {
            speaker: 'guest',
            text: 'Oh, I see. Can the fish be prepared without the spicy seasoning?',
          },
          {
            speaker: 'student',
            text: 'Let me check whether our chef can adjust the seasoning for you.',
          },
          {
            speaker: 'guest',
            text: 'How much is the fish?',
          },
          {
            speaker: 'student',
            text: 'It is one hundred and ten thousand rupiah.',
          },
          {
            speaker: 'guest',
            text: "That's slightly above my budget. I'm hoping to spend around one hundred thousand rupiah on my main course.",
          },
          {
            speaker: 'student',
            text: 'In that case, I would recommend the Grilled Chicken. It is within your budget and may be modified according to your dietary preferences, once the kitchen confirms the request.',
          },
          {
            speaker: 'guest',
            text: "All right. I'll probably go with the chicken. Could you check those ingredients for me first?",
          },
          {
            speaker: 'student',
            text: 'Certainly, Madam. Please allow me a moment to consult our kitchen team.',
          },
          {
            speaker: 'student',
            text: 'Thank you for waiting. Our chef has confirmed that the chicken can be prepared without dairy products or chilli. We can also replace the mashed potatoes with steamed rice without an additional charge. Extra vegetables are available at ten thousand rupiah.',
          },
          {
            speaker: 'guest',
            text: "Hmm, in that case, I'll just have the regular portion of vegetables. I don't need the extra ones.",
          },
          {
            speaker: 'student',
            text: 'Certainly. One Grilled Chicken with steamed rice and the regular portion of vegetables. Would you like a starter?',
          },
          {
            speaker: 'guest',
            text: 'I was thinking about the Pumpkin Soup. Does it contain cream?',
          },
          {
            speaker: 'student',
            text: "It is described as a creamy pumpkin soup. According to the kitchen's confirmation for today's menu, it contains dairy cream. May I suggest the Garden Salad instead? The kitchen has confirmed that its lemon dressing contains no dairy ingredients.",
          },
          {
            speaker: 'guest',
            text: "All right, I'll have the Garden Salad, but could you serve the dressing separately?",
          },
          {
            speaker: 'student',
            text: 'Of course, Madam. One Garden Salad with lemon dressing on the side. May I offer you something to drink?',
          },
          {
            speaker: 'guest',
            text: 'What non-alcoholic drinks do you have?',
          },
          {
            speaker: 'student',
            text: 'We have fresh orange juice, iced tea, and mineral water.',
          },
          {
            speaker: 'guest',
            text: "I'll have an iced tea, please. No sugar and very little ice.",
          },
          {
            speaker: 'student',
            text: 'Certainly. One unsweetened iced tea with light ice.',
          },
          {
            speaker: 'guest',
            text: "Actually, I've changed my mind. Could I have mineral water instead? I'm trying to drink more water.",
          },
          {
            speaker: 'student',
            text: 'Of course. I will replace the iced tea with mineral water. Would you prefer it chilled or at room temperature?',
          },
          {
            speaker: 'guest',
            text: 'Room temperature, please.',
          },
          {
            speaker: 'student',
            text: 'Certainly. Would you like your salad served before the main course, or would you prefer everything to be served together?',
          },
          {
            speaker: 'guest',
            text: 'The salad first, please. I\u2019m not in a hurry.',
          },
          {
            speaker: 'student',
            text: 'Very well. May I repeat your order to ensure everything is correct?',
          },
          {
            speaker: 'guest',
            text: 'Yes, please.',
          },
          {
            speaker: 'student',
            text: 'You have ordered one Garden Salad with lemon dressing on the side, followed by one Grilled Chicken prepared without dairy products or chilli, served with steamed rice and the regular portion of vegetables. You would also like one mineral water at room temperature. Is that correct?',
          },
          {
            speaker: 'guest',
            text: "Yes, that's correct. Please make sure there is no butter on the vegetables either.",
          },
          {
            speaker: 'student',
            text: 'Certainly, Madam. I will include that instruction and reconfirm it with our kitchen team before the meal is prepared.',
          },
          {
            speaker: 'student',
            text: 'The chef has confirmed your request. We will prepare the vegetables without butter.',
          },
          {
            speaker: 'guest',
            text: 'Perfect. Thank you for being so helpful.',
          },
          {
            speaker: 'student',
            text: "You're most welcome, Madam. Thank you for your order. Please let me know if you need anything else.",
          },
        ],
        rules: [
          {
            key: 'stay-in-role',
            text: 'Speak only as the waiter or waitress; the guest is dining at table 05.',
          },
          {
            key: 'never-invent-kitchen-verification',
            text: 'Use only the verified kitchen results and menu facts provided here; never invent an ingredient answer, charge or preparation result.',
          },
          {
            key: 'disclose-and-verify-dietary-needs',
            text: 'Ask about allergies, intolerances and preferences before recommending, and verify any dietary claim with the kitchen before confirming it.',
          },
          {
            key: 'recommend-within-budget',
            text: 'Recommend dishes that fit the guest\u2019s stated budget and explain honestly when an option does not.',
          },
          {
            key: 'remember-order-changes',
            text: 'Remember every confirmed dish, modification, substitution and cancellation; the iced tea is replaced by mineral water at room temperature.',
          },
          {
            key: 'recap-before-confirmation',
            text: 'Recap the full order, including dietary instructions and serving sequence, and obtain confirmation.',
          },
          {
            key: 'no-grammar-teaching',
            text: 'Do not correct grammar or act as an examiner during the encounter; respond as a restaurant guest would.',
          },
        ],
        simulationFacts: [
          {
            key: 'guest_identity',
            description: 'Guest identity and table',
            value: 'Sarah Johnson, table 05, dining alone, first visit',
          },
          {
            key: 'main_course_budget',
            description: 'Guest\u2019s main-course budget',
            value: 'Around IDR 100,000',
          },
          {
            key: 'lactose_intolerance',
            description: 'Guest dietary requirement',
            value:
              'Lactose intolerance, not a milk allergy; avoids butter and cream',
          },
          {
            key: 'spice_tolerance',
            description: 'Guest tolerance for spicy food',
            value: 'Cannot tolerate spicy food',
          },
          {
            key: 'preferred_foods',
            description: 'Guest food preference',
            value: 'Chicken and vegetables, nothing too heavy',
          },
          {
            key: 'kitchen_chicken_verification',
            description: 'Verified chicken preparation',
            value:
              'Chicken can be prepared without dairy or chilli and served with steamed rice',
          },
          {
            key: 'vegetable_preparation',
            description: 'Verified vegetable modification',
            value: 'Vegetables can be prepared without butter',
          },
          {
            key: 'rice_substitution_charge',
            description: 'Cost of replacing mashed potatoes with steamed rice',
            value: 'No additional charge',
          },
          {
            key: 'extra_vegetables_charge',
            description: 'Cost of an extra portion of vegetables',
            value: 'IDR 10,000',
          },
          {
            key: 'salad_dressing',
            description: 'Verified salad dressing',
            value: 'Lemon dressing, dairy-free, can be served on the side',
          },
          {
            key: 'pumpkin_soup',
            description: 'Verified soup ingredients',
            value: 'Contains dairy cream, so unsuitable for the guest',
          },
          {
            key: 'beverage_availability',
            description: 'Beverages available',
            value:
              'Fresh orange juice, iced tea, mineral water (chilled or room temperature)',
          },
          {
            key: 'serving_sequence',
            description: 'Requested serving sequence',
            value: 'Salad first, main course afterwards',
          },
        ],
        simulationEvents: [
          {
            key: 'kitchen-verification-chicken',
            trigger:
              'The waiter consults the kitchen about dairy, chilli and the rice substitution',
            outcomes: [
              {
                key: 'chicken-preparation-confirmed',
                description:
                  'The chef confirms the chicken can be prepared without dairy or chilli, the rice substitution is free and extra vegetables cost IDR 10,000',
                factKeys: [
                  'kitchen_chicken_verification',
                  'rice_substitution_charge',
                  'extra_vegetables_charge',
                ],
              },
              {
                key: 'soup-and-dressing-verified',
                description:
                  'The pumpkin soup is confirmed to contain dairy cream; the lemon dressing is confirmed dairy-free',
                factKeys: ['pumpkin_soup', 'salad_dressing'],
              },
            ],
          },
          {
            key: 'kitchen-verification-vegetables',
            trigger:
              'The guest asks for the vegetables without butter after the order recap',
            outcomes: [
              {
                key: 'vegetables-without-butter-confirmed',
                description:
                  'The chef confirms the vegetables can be prepared without butter',
                factKeys: ['vegetable_preparation'],
                invalidatesFactKeys: ['vegetable_preparation'],
              },
            ],
          },
          {
            key: 'final-order-recap',
            trigger:
              'The waiter reads back the final order, the mineral water change and the serving sequence after the kitchen vegetable confirmation',
            requiresEventKeys: [
              'kitchen-verification-chicken',
              'kitchen-verification-vegetables',
            ],
            outcomes: [
              {
                key: 'recap-confirmed',
                description:
                  'The waiter confirms the final order recap, mineral water at room temperature, starter-then-main serving sequence and all verified kitchen dietary details with the kitchen',
                factKeys: [
                  'kitchen_chicken_verification',
                  'vegetable_preparation',
                  'rice_substitution_charge',
                  'extra_vegetables_charge',
                  'salad_dressing',
                  'pumpkin_soup',
                  'beverage_availability',
                  'serving_sequence',
                ],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'no-preference-check',
            utterance: 'Why do you think that dish would suit me?',
            competence: 'Justification',
          },
          {
            triggerKey: 'unfamiliar-terminology',
            utterance: 'What do you mean by pan-seared?',
            competence: 'Paraphrasing',
          },
          {
            triggerKey: 'no-ingredient-verification',
            utterance: 'Are you sure there is no butter in it?',
            competence: 'Verification',
          },
          {
            triggerKey: 'over-budget',
            utterance: 'Do you have something within my budget?',
            competence: 'Negotiation',
          },
          {
            triggerKey: 'wrong-beverage',
            utterance: 'Sorry, didn\u2019t I change my drink to mineral water?',
            competence: 'Repair',
          },
          {
            triggerKey: 'no-order-recap',
            utterance: 'Could you read my order back to me, please?',
            competence: 'Confirmation',
          },
          {
            triggerKey: 'dietary-omission',
            utterance: 'Did you remember that I can\u2019t have dairy?',
            competence: 'Active listening',
          },
        ],
        // DERIVED from the scenario objectives; the source describes the
        // mission in prose and does not publish machine-readable rules.
        // Requires academic validation before it drives any assessment.
        objectiveRules: [
          {
            objectiveKey: 'identify-sarah-preferences',
            rule: 'The waiter asks about food preferences, budget and dietary requirements before recommending a dish.',
            required: true,
          },
          {
            objectiveKey: 'recommend-within-budget',
            rule: 'The waiter recommends a dish within the guest\u2019s budget and explains why an option above budget or containing dairy is unsuitable.',
            required: true,
          },
          {
            objectiveKey: 'verify-and-recap',
            rule: 'The waiter verifies dairy, chilli, substitution and charge questions before confirming, then recaps the final order including the drink change and serving sequence.',
            required: true,
            verifiedFactKeys: [
              'kitchen_chicken_verification',
              'vegetable_preparation',
              'rice_substitution_charge',
              'extra_vegetables_charge',
              'pumpkin_soup',
              'salad_dressing',
              'beverage_availability',
              'serving_sequence',
            ],
          },
          {
            objectiveKey: 'close-professionally',
            rule: 'The waiter thanks the guest and closes the interaction naturally after confirming the order.',
            required: true,
            closing: true,
          },
        ],
        expectedOutcome: {
          kind: 'order-confirmed',
          requirements: [
            'One Garden Salad with dairy-free lemon dressing on the side',
            'One Grilled Chicken without dairy or chilli, with steamed rice instead of mashed potatoes and the regular portion of vegetables without butter',
            'One mineral water at room temperature',
            'Dietary alert recorded: lactose intolerance, avoid dairy',
            'Serving sequence: starter then main course',
            'Iced tea cancelled',
            'Kitchen notified of the dietary and preparation instructions',
          ],
        },
      },
      activity: {
        questions: [
          {
            sourceKey: 'U2-C1-01',
            questionType: 'true_false',
            questionText:
              'Sarah prefers a heavy meal with strong, spicy flavours.',
            referenceAnswer:
              'False — she prefers something light and cannot tolerate spicy food.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-02',
            questionType: 'true_false',
            questionText:
              'Sarah has lactose intolerance rather than a milk allergy.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-03',
            questionType: 'true_false',
            questionText:
              'The kitchen confirmed that replacing mashed potatoes with steamed rice would cost extra.',
            referenceAnswer: 'False — the substitution is free.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-04',
            questionType: 'true_false',
            questionText:
              'Sarah chose the regular portion of vegetables after hearing the extra charge.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-05',
            questionType: 'true_false',
            questionText:
              'Sarah wanted the starter and main course served together.',
            referenceAnswer: 'False — she wanted the salad first.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-06',
            questionType: 'short_answer',
            questionText: 'What two kinds of food does Sarah usually enjoy?',
            referenceAnswer: 'Chicken and vegetables.',
            expectedPoints: ['Chicken and vegetables.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-07',
            questionType: 'short_answer',
            questionText:
              'Why did Sarah decide against the Balinese Grilled Fish?',
            referenceAnswer:
              'It exceeded her main-course budget (IDR 110,000 versus around IDR 100,000).',
            expectedPoints: ['It exceeded her main-course budget.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-08',
            questionType: 'short_answer',
            questionText:
              'Why did the waiter recommend Garden Salad instead of Pumpkin Soup?',
            referenceAnswer:
              'The soup contains dairy cream; the salad dressing was confirmed to contain no dairy ingredients.',
            expectedPoints: [
              'The soup contains dairy cream and the salad dressing was confirmed dairy-free.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-09',
            questionType: 'short_answer',
            questionText:
              'What was Sarah\u2019s final beverage order, including its temperature?',
            referenceAnswer: 'One mineral water at room temperature.',
            expectedPoints: ['Mineral water at room temperature.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-10',
            questionType: 'short_answer',
            questionText:
              'What additional instruction did Sarah give about the vegetables during the order recap?',
            referenceAnswer: 'Prepare the vegetables without butter.',
            expectedPoints: ['The vegetables must be prepared without butter.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-11',
            questionType: 'sentence_completion',
            questionText:
              'Sarah\u2019s main-course budget was approximately IDR ________.',
            referenceAnswer: '100,000.',
            expectedPoints: ['100,000'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-12',
            questionType: 'sentence_completion',
            questionText: 'The Grilled Chicken cost IDR ________.',
            referenceAnswer: '95,000.',
            expectedPoints: ['95,000'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-13',
            questionType: 'sentence_completion',
            questionText:
              'The kitchen confirmed that extra vegetables cost IDR ________.',
            referenceAnswer: '10,000.',
            expectedPoints: ['10,000'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-14',
            questionType: 'sentence_completion',
            questionText:
              'Sarah requested the lemon dressing to be served on the ________.',
            referenceAnswer: 'side.',
            expectedPoints: ['side'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-15',
            questionType: 'sentence_completion',
            questionText:
              'Sarah initially ordered unsweetened iced tea with ________ ice.',
            referenceAnswer: 'light / very little.',
            expectedPoints: ['light / very little'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C1-16',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Sarah asked whether the chicken marinade contained chilli, but you were unsure, what would you say or do?',
            referenceAnswer:
              'Explain that you will verify the marinade with the chef before confirming; do not guess.',
            // DERIVED criteria split: the source supplies a model answer and a
            // 2-point completeness rule, not published criteria labels.
            expectedPoints: [
              'A: acknowledges that the answer must be verified instead of guessed',
              'B: states that the marinade will be checked with the chef before confirming',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C1-17',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Sarah wanted extra vegetables while keeping her main course around IDR 100,000, how would you explain her options?',
            referenceAnswer:
              'Explain that chicken plus extra vegetables costs IDR 105,000; offer the regular portion at IDR 95,000 or let her decide.',
            // DERIVED criteria split: see U2-C1-16.
            expectedPoints: [
              'A: states the verified charge (chicken IDR 95,000 plus extra vegetables IDR 10,000)',
              'B: lets the guest choose between the regular portion and the additional charge',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C1-18',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Sarah changed her drink after you recorded iced tea, how would you update the order?',
            referenceAnswer:
              'Remove the iced tea, record mineral water at the requested temperature, and reconfirm the change.',
            // DERIVED criteria split: see U2-C1-16.
            expectedPoints: [
              'A: removes the cancelled iced tea from the order',
              'B: records the replacement beverage with its temperature and reconfirms it',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C1-19',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Sarah asked for butter-free vegetables only after you repeated the order, how would you respond?',
            referenceAnswer:
              'Acknowledge, add the instruction and verify with the kitchen before preparation.',
            // DERIVED criteria split: see U2-C1-16.
            expectedPoints: [
              'A: acknowledges the late request without complaint',
              'B: adds the instruction and verifies it with the kitchen before preparation',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C1-20',
            questionType: 'case_study',
            questionText:
              'If you were the waiter, give a final spoken order confirmation for Sarah, including her dietary requests and serving sequence.',
            referenceAnswer:
              'One Garden Salad with dairy-free lemon dressing on the side, then one Grilled Chicken without dairy or chilli, with steamed rice and regular vegetables without butter; one room-temperature mineral water.',
            // DERIVED criteria split: see U2-C1-16.
            expectedPoints: [
              'A: recap of the salad, the modified chicken with rice and the room-temperature mineral water',
              'B: includes the dairy-free and no-butter instructions and the serving sequence',
            ],
            maxPoints: 2,
          },
        ],
      },
      vocabFocus: { references: vocabularyReferences },
    },
    {
      slug: 'guest-allergy-order-changes',
      sourceMetadata: {
        suggestedLevel: 'B2',
        suggestedDuration: '8–10 minutes',
      },
      title: 'The Guest with a Food Allergy and Multiple Order Changes',
      summary:
        'Michael Anderson, dining with a vegetarian companion at table 12, has a severe crustacean allergy, must leave in forty minutes and changes the order repeatedly.',
      objectives: [
        {
          key: 'clarify-allergy-severity',
          text: 'Clarify the severity of the allergy and the companion\u2019s vegetarian requirements before recommending.',
        },
        {
          key: 'verify-preparation',
          text: 'Verify ingredients, shared equipment and cross-contact risk honestly instead of giving assurances.',
        },
        {
          key: 'escalate-and-confirm',
          text: 'Escalate to the chef or supervisor when needed and confirm the final order after the cancellations.',
        },
      ],
      context: {
        setting: 'Ocean View Restaurant',
        studentRole: 'Waiter / Waitress',
        brief:
          'Clarify allergy severity, verify ingredients and preparation, explain limitations, escalate appropriately, manage order changes and confirm final requests.',
        facts: [
          {
            key: 'guest_party',
            description: 'Guest party at the table',
            value:
              'Table 12, two diners: Michael Anderson and his vegetarian companion',
          },
          {
            key: 'allergy_severity',
            description: 'Severe allergy reported by the guest',
            value:
              'Severe allergy to shrimp and crab; also avoids lobster; finfish is acceptable; even a small amount could cause a serious reaction',
          },
          {
            key: 'fish_of_the_day',
            description: 'Verified fish selection',
            value: 'Snapper',
          },
          {
            key: 'shrimp_paste',
            description: 'Verified seasoning content',
            value:
              'The traditional Balinese spice mixture contains shrimp paste',
          },
          {
            key: 'shared_grill',
            description: 'Verified equipment use',
            value: 'The grill is shared with crustaceans',
          },
          {
            key: 'salmon_preparation',
            description: 'Verified salmon preparation',
            value:
              'Can be prepared in a separately cleaned pan, utensils and preparation area; residual cross-contact risk remains',
          },
          {
            key: 'chicken_preparation',
            description: 'Verified chicken preparation',
            value:
              'Can be prepared in a separately cleaned pan with verified ingredients and separate utensils; residual cross-contact risk cannot be eliminated',
          },
          {
            key: 'vegetarian_pasta',
            description: 'Verified vegetarian pasta modification',
            value:
              'Lighter cream sauce, extra mushrooms, no parmesan, no meat or fish stock',
          },
          {
            key: 'additional_mushrooms_charge',
            description: 'Cost of additional mushrooms',
            value: 'IDR 10,000',
          },
          {
            key: 'preparation_estimate',
            description: 'Verified preparation estimate',
            value: 'Both main courses: twenty to twenty-five minutes',
          },
          {
            key: 'pumpkin_soup',
            description: 'Verified soup content',
            value:
              'Vegetable stock and dairy cream, no meat or fish ingredients',
          },
          {
            key: 'time_constraint',
            description: 'Guest time constraint',
            value: 'Must leave in about forty minutes for a booked tour',
          },
          {
            key: 'beverages',
            description: 'Beverages ordered',
            value:
              'One fresh orange juice without added sugar and one chilled mineral water',
          },
          {
            key: 'cancelled_item',
            description: 'Item cancelled before confirmation',
            value: 'Pumpkin Soup',
          },
        ],
        notes: DEVELOPMENT_NOTES,
      },
      materials: materialDoc([
        heading(2, 'Allergy-service checklist'),
        orderedList([
          'Ask which allergens are involved and how severe the reaction can be.',
          'Verify ingredients, marinades, stocks and shared equipment with the kitchen.',
          'Never guarantee a completely allergen-free environment; describe the residual risk honestly.',
          'Offer chef or supervisor consultation before the order is confirmed.',
          'Confirm the vegetarian requirements, including stock and cheese.',
          'Check the guest\u2019s time constraint and give only verified preparation estimates.',
          'Recap the final order after every change and cancellation.',
        ]),
        heading(2, 'Useful language'),
        bulletList([
          'May I clarify whether your allergy also includes other crustaceans, such as lobster?',
          'I will notify our chef and verify the ingredients, cooking equipment and preparation procedures before recommending a dish.',
          'Because the kitchen handles crustaceans, we cannot guarantee a completely allergen-free environment.',
        ]),
      ]),
      conversation: {
        initiator: 'student',
        guestProfile: {
          name: 'Michael Anderson',
          personality: ['polite', 'cautious', 'detail-oriented'],
          preferences: [
            'seafood and local cuisine when it is safe',
            'no unnecessary risk',
            'a vegetarian option for his companion',
          ],
          requirements: [
            'severe crustacean allergy: shrimp, crab and lobster',
            'finfish is acceptable',
            'companion is vegetarian and eats dairy and eggs',
            'must leave in about forty minutes',
            'wants chef or supervisor consultation before confirming',
          ],
          brief:
            'Visiting Bali and dining at table 12 with his vegetarian companion. Wants local food but will not accept any allergen risk; asks about ingredients, shared equipment and cross-contact, requests chef verification and may decline food if safety cannot be established.',
        },
        studentRole: 'Waiter / Waitress',
        meaning:
          'Clarify the allergy and the companion\u2019s requirements, verify preparation honestly, escalate when needed, absorb every order change and confirm the final order.',
        referenceDialogues: [
          {
            speaker: 'student',
            text: 'Good afternoon. Welcome to Ocean View Restaurant. Have you had a chance to look at our menu?',
          },
          {
            speaker: 'guest',
            text: "Good afternoon. Yes, we've been looking at it for a few minutes, but we have some questions before ordering.",
          },
          {
            speaker: 'student',
            text: "Certainly, Sir. I'd be delighted to assist you.",
          },
          {
            speaker: 'guest',
            text: "We're visiting Bali, and I'd really like to try something local. What would you recommend?",
          },
          {
            speaker: 'student',
            text: "May I recommend today's special, our Balinese Grilled Fish? It is prepared with traditional Balinese spices and served with steamed rice and sambal matah.",
          },
          {
            speaker: 'guest',
            text: 'That sounds interesting. What kind of fish do you use?',
          },
          {
            speaker: 'student',
            text: "The type of fish depends on today's supply. Please allow me to confirm today's selection with our kitchen.",
          },
          {
            speaker: 'guest',
            text: 'Before you do that, I should mention that I have a severe allergy to shrimp and crab.',
          },
          {
            speaker: 'student',
            text: 'Thank you for informing me, Sir. May I clarify whether your allergy also includes other crustaceans, such as lobster, or whether you have any other seafood allergies?',
          },
          {
            speaker: 'guest',
            text: 'I also avoid lobster. I can eat finfish, but even a small amount of shrimp or crab could cause a serious reaction.',
          },
          {
            speaker: 'student',
            text: 'I understand, Sir. I will notify our chef and verify the ingredients, cooking equipment, and preparation procedures before recommending a dish.',
          },
          {
            speaker: 'guest',
            text: "Does the Balinese seasoning contain shrimp paste? I've heard that it's quite common in Indonesian cooking.",
          },
          {
            speaker: 'student',
            text: 'Some traditional Balinese seasonings may contain shrimp paste. I would not want to give you inaccurate information, so I will confirm the exact ingredients with our chef.',
          },
          {
            speaker: 'guest',
            text: 'What about the grill? Do you cook shrimp and fish on the same grill?',
          },
          {
            speaker: 'student',
            text: 'That is an important concern. I will check whether the grill is shared and whether our kitchen can manage the risk of allergen cross-contact.',
          },
          {
            speaker: 'guest',
            text: "Thank you. I'd rather not take any unnecessary risks.",
          },
          {
            speaker: 'student',
            text: 'Absolutely, Sir. Your safety is our priority. Please allow me a moment to consult our chef.',
          },
          {
            speaker: 'student',
            text: "Thank you for waiting. Our chef has confirmed that today's fish is snapper. However, the traditional spice mixture contains shrimp paste, and the grill is shared with crustaceans. We are therefore unable to recommend the Balinese Grilled Fish for your allergy.",
          },
          {
            speaker: 'guest',
            text: "Oh, that's disappointing. What about the Pan-Seared Salmon?",
          },
          {
            speaker: 'student',
            text: 'The salmon is cooked in a pan and served with lemon butter sauce and steamed vegetables. I can ask the chef whether the ingredients and preparation process are suitable for your allergy.',
          },
          {
            speaker: 'guest',
            text: 'Would it be cooked in a separate pan?',
          },
          {
            speaker: 'student',
            text: 'According to our chef, it can be prepared using a separately cleaned pan, utensils, and preparation area. The ingredients have been checked, but because the kitchen handles crustaceans, we cannot guarantee a completely allergen-free environment.',
          },
          {
            speaker: 'guest',
            text: "I appreciate your transparency, but given the severity of my allergy, I think I'd prefer something other than seafood.",
          },
          {
            speaker: 'student',
            text: 'Certainly. Would you consider our herb-grilled chicken, provided that the chef can confirm an appropriate preparation method for you?',
          },
          {
            speaker: 'guest',
            text: 'Is the chicken cooked on the same grill as the seafood?',
          },
          {
            speaker: 'student',
            text: 'It normally is. However, I will ask whether our chef can prepare the chicken in a separately cleaned pan rather than using the shared grill.',
          },
          {
            speaker: 'guest',
            text: 'That would be preferable. Please check whether the chicken marinade also contains any seafood-based ingredients.',
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. I will verify both the marinade and the preparation method.',
          },
          {
            speaker: 'guest',
            text: "While you're checking, my partner is vegetarian. What options do you have for her?",
          },
          {
            speaker: 'student',
            text: 'May I suggest our Garden Salad, Pumpkin Soup, or Mushroom Pasta? Before confirming, may I ask whether she consumes dairy products and eggs?',
          },
          {
            speaker: 'guest',
            text: "Yes, she eats dairy and eggs, but she doesn't eat meat, fish, or animal-based stock.",
          },
          {
            speaker: 'student',
            text: 'Thank you. I will verify the stock used in the soup and whether the cheese in the pasta is suitable for vegetarians.',
          },
          {
            speaker: 'guest',
            text: "Good point. What's in the Mushroom Pasta?",
          },
          {
            speaker: 'student',
            text: 'It contains pasta, mushrooms, garlic, cream sauce, and parmesan cheese.',
          },
          {
            speaker: 'guest',
            text: "Is it quite rich? She doesn't really like heavy cream sauces.",
          },
          {
            speaker: 'student',
            text: 'It is a creamy dish, but I can check whether the chef can prepare it with a lighter sauce and without unsuitable cheese.',
          },
          {
            speaker: 'guest',
            text: 'That sounds good. Could she have extra mushrooms and no parmesan?',
          },
          {
            speaker: 'student',
            text: 'Certainly. I will check whether those modifications are available.',
          },
          {
            speaker: 'guest',
            text: 'One more thing. We need to leave in about forty minutes. Is that enough time for lunch?',
          },
          {
            speaker: 'student',
            text: 'Thank you for letting me know. I will check the estimated preparation time with our kitchen before confirming your order.',
          },
          {
            speaker: 'guest',
            text: "Great. We don't want to rush you, but we have a tour booked this afternoon.",
          },
          {
            speaker: 'student',
            text: 'I completely understand. Please allow me a moment to confirm your requests with the chef.',
          },
          {
            speaker: 'student',
            text: 'Thank you for your patience. Our chef can prepare the chicken in a separately cleaned pan using verified ingredients and separate utensils. However, we cannot eliminate all cross-contact risk in our shared kitchen. The chef can also prepare the Mushroom Pasta with a lighter cream sauce, extra mushrooms, no parmesan and no meat or fish stock. Both main courses are estimated to take twenty to twenty-five minutes.',
          },
          {
            speaker: 'guest',
            text: "Thank you. Given my allergy, I'd like to speak directly with the chef or your supervisor before confirming my meal.",
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. I will arrange for our chef or supervisor to speak with you and explain the precautions in more detail.',
          },
          {
            speaker: 'guest',
            text: 'Thank you for arranging that. I\u2019ll proceed with the specially prepared chicken as discussed with your chef.',
          },
          {
            speaker: 'student',
            text: 'Certainly. Would you like the chicken with mashed potatoes and vegetables, as listed on our menu?',
          },
          {
            speaker: 'guest',
            text: 'Could I have steamed rice instead of mashed potatoes? And please don\u2019t add any extra sauce.',
          },
          {
            speaker: 'student',
            text: 'Of course. The kitchen has confirmed that substitution is available. One specially prepared chicken with steamed rice, vegetables, and no extra sauce.',
          },
          {
            speaker: 'guest',
            text: 'Yes. My partner will have the Mushroom Pasta.',
          },
          {
            speaker: 'student',
            text: 'Certainly. One Mushroom Pasta with a lighter cream sauce, extra mushrooms, and no parmesan.',
          },
          {
            speaker: 'guest',
            text: 'Actually, is the Pumpkin Soup suitable for vegetarians?',
          },
          {
            speaker: 'student',
            text: "Our chef has confirmed that today's Pumpkin Soup is prepared with vegetable stock and dairy cream, with no meat or fish ingredients.",
          },
          {
            speaker: 'guest',
            text: "Okay, she'd like a portion of that as well.",
          },
          {
            speaker: 'student',
            text: 'Certainly. Would you like the soup served before the pasta?',
          },
          {
            speaker: 'guest',
            text: "Normally, yes, but because we're short of time, could you serve the soup and both main courses together?",
          },
          {
            speaker: 'student',
            text: 'Certainly. I will request that all dishes be served together and inform our kitchen of your time constraint.',
          },
          {
            speaker: 'guest',
            text: 'Thank you. Could we also have two fresh orange juices? No added sugar, please.',
          },
          {
            speaker: 'student',
            text: 'Of course. Two fresh orange juices without added sugar.',
          },
          {
            speaker: 'guest',
            text: 'Actually, make that one orange juice and one mineral water.',
          },
          {
            speaker: 'student',
            text: 'Certainly. One fresh orange juice without added sugar and one mineral water. Would you prefer the water chilled or at room temperature?',
          },
          {
            speaker: 'guest',
            text: 'Chilled, please.',
          },
          {
            speaker: 'student',
            text: 'Very well. Is there anything else I can assist you with?',
          },
          {
            speaker: 'guest',
            text: 'Could you tell me the prices of the chicken and pasta again?',
          },
          {
            speaker: 'student',
            text: 'The chicken is ninety-five thousand rupiah, and the Mushroom Pasta is eighty-five thousand rupiah. The additional mushrooms cost ten thousand rupiah, as confirmed by our kitchen.',
          },
          {
            speaker: 'guest',
            text: "That's fine. But please make sure the pasta contains no meat-based stock.",
          },
          {
            speaker: 'student',
            text: 'Certainly. I will include that instruction on the order ticket.',
          },
          {
            speaker: 'guest',
            text: "And please make sure the kitchen knows about my allergy. I don't want my instructions to get lost.",
          },
          {
            speaker: 'student',
            text: 'Absolutely, Sir. Your severe crustacean allergy will be clearly marked on the order ticket, and I will communicate it directly to our chef and supervisor.',
          },
          {
            speaker: 'guest',
            text: "Excellent. Could you repeat everything we've ordered?",
          },
          {
            speaker: 'student',
            text: 'Certainly. For you, one herb-seasoned chicken prepared in a separately cleaned pan according to the allergen precautions discussed with our chef, served with steamed rice and vegetables, without extra sauce. For your partner, one vegetarian Mushroom Pasta with lighter cream sauce, extra mushrooms, no parmesan, and no meat or fish stock, together with one Pumpkin Soup. For beverages, one fresh orange juice without added sugar and one chilled mineral water. All food should be served together. Is everything correct?',
          },
          {
            speaker: 'guest',
            text: "Almost. My partner has just decided she doesn't want the soup after all. Could you cancel it?",
          },
          {
            speaker: 'student',
            text: 'Certainly, Sir. I will remove the Pumpkin Soup. May I confirm that your final order is one specially prepared chicken, one modified Mushroom Pasta, one fresh orange juice, and one chilled mineral water, with all the dietary and preparation instructions we have just discussed?',
          },
          {
            speaker: 'guest',
            text: "Yes, that's everything.",
          },
          {
            speaker: 'student',
            text: 'Thank you. The estimated preparation time is twenty to twenty-five minutes. I will inform you if there is any unexpected delay.',
          },
          {
            speaker: 'guest',
            text: "That's great. Thank you for taking our dietary requirements seriously.",
          },
          {
            speaker: 'student',
            text: "You're most welcome, Sir. Thank you for your patience and for sharing your dietary requirements with us. We hope you enjoy your dining experience.",
          },
        ],
        rules: [
          {
            key: 'stay-in-role',
            text: 'Speak only as the waiter or waitress; two guests are dining at table 12.',
          },
          {
            key: 'never-invent-kitchen-verification',
            text: 'Use only the verified kitchen results and simulation facts provided here; never invent a fish selection, ingredient answer or preparation method.',
          },
          {
            key: 'never-guarantee-zero-risk',
            text: 'Describe verified precautions and the residual cross-contact risk honestly; never promise a completely allergen-free environment.',
          },
          {
            key: 'clarify-allergy-scope',
            text: 'Clarify which allergens are involved and how severe the reaction can be before recommending a dish.',
          },
          {
            key: 'verify-vegetarian-requirements',
            text: 'Verify stock, cheese and every requested modification for the vegetarian companion.',
          },
          {
            key: 'escalate-when-needed',
            text: 'Offer chef or supervisor consultation before confirmation; the guest may decline food if safety cannot be established.',
          },
          {
            key: 'respect-time-constraint',
            text: 'Give only the verified twenty to twenty-five minute estimate and inform the guest of an unexpected delay.',
          },
          {
            key: 'remember-order-changes',
            text: 'Remember every change, including one orange juice instead of two and the cancelled Pumpkin Soup, and recap the final order.',
          },
        ],
        simulationFacts: [
          {
            key: 'guest_identity',
            description: 'Guest identity and table',
            value: 'Michael Anderson, table 12, two diners, visiting Bali',
          },
          {
            key: 'allergy_severity',
            description: 'Reported allergy',
            value:
              'Severe allergy to shrimp and crab, also avoids lobster, finfish acceptable',
          },
          {
            key: 'fish_of_the_day',
            description: 'Verified fish selection',
            value: 'Snapper',
          },
          {
            key: 'shrimp_paste',
            description: 'Verified spice mixture',
            value:
              'The traditional Balinese spice mixture contains shrimp paste',
          },
          {
            key: 'shared_grill',
            description: 'Verified grill use',
            value: 'Shared with crustaceans',
          },
          {
            key: 'salmon_preparation',
            description: 'Verified salmon preparation',
            value:
              'Separately cleaned pan, utensils and preparation area; ingredients checked; residual cross-contact risk remains',
          },
          {
            key: 'chicken_preparation',
            description: 'Verified chicken preparation',
            value:
              'Separately cleaned pan, verified ingredients, separate utensils; all cross-contact risk cannot be eliminated',
          },
          {
            key: 'vegetarian_pasta_modification',
            description: 'Verified vegetarian pasta modification',
            value:
              'Lighter cream sauce, extra mushrooms, no parmesan, no meat or fish stock',
          },
          {
            key: 'additional_mushrooms_charge',
            description: 'Additional mushrooms charge',
            value: 'IDR 10,000',
          },
          {
            key: 'preparation_estimate',
            description: 'Verified preparation estimate',
            value: 'Twenty to twenty-five minutes for both main courses',
          },
          {
            key: 'pumpkin_soup',
            description: 'Verified soup content',
            value:
              'Vegetable stock and dairy cream, no meat or fish ingredients',
          },
          {
            key: 'time_constraint',
            description: 'Guest time constraint',
            value: 'Must leave in about forty minutes for a booked tour',
          },
          {
            key: 'beverages',
            description: 'Final beverages',
            value:
              'One fresh orange juice without added sugar, one chilled mineral water',
          },
          {
            key: 'cancelled_item',
            description: 'Cancelled item',
            value: 'Pumpkin Soup removed from the order before confirmation',
          },
          {
            key: 'allergy_ticket_marked',
            description: 'Allergy marking on the final order ticket',
            value:
              'Severe crustacean allergy marked on the order ticket and communicated to the chef and supervisor',
          },
          {
            key: 'consultation_completed',
            description: 'Chef or supervisor consultation',
            value:
              'Chef or supervisor consultation offered and arranged before final confirmation',
          },
        ],
        simulationEvents: [
          {
            key: 'kitchen-verification-fish',
            trigger:
              'The waiter consults the kitchen about the fish, the spice mixture and the grill',
            outcomes: [
              {
                key: 'fish-not-recommended',
                description:
                  'The chef confirms the fish is snapper, the spice mixture contains shrimp paste and the grill is shared, so the Balinese Grilled Fish cannot be recommended',
                factKeys: ['fish_of_the_day', 'shrimp_paste', 'shared_grill'],
              },
            ],
          },
          {
            key: 'kitchen-verification-salmon',
            trigger:
              'The guest asks whether the salmon can be cooked in a separate pan',
            outcomes: [
              {
                key: 'salmon-preparation-confirmed',
                description:
                  'The chef confirms a separately cleaned pan, utensils and preparation area, with residual cross-contact risk',
                factKeys: ['salmon_preparation'],
              },
            ],
          },
          {
            key: 'kitchen-verification-mains',
            trigger:
              'The waiter confirms the chicken, the pasta modification and the time constraint with the chef',
            outcomes: [
              {
                key: 'chicken-and-pasta-confirmed',
                description:
                  'The chef confirms the chicken in a separately cleaned pan, the modified vegetarian pasta and a twenty to twenty-five minute estimate',
                factKeys: [
                  'chicken_preparation',
                  'vegetarian_pasta_modification',
                  'preparation_estimate',
                  'additional_mushrooms_charge',
                ],
              },
            ],
          },
          {
            key: 'chef-or-supervisor-consultation',
            trigger:
              'The guest asks to speak directly with the chef or supervisor before confirming',
            outcomes: [
              {
                key: 'consultation-arranged',
                description:
                  'The chef or supervisor explains the precautions; the guest decides whether to proceed and may decline food if the kitchen cannot accommodate the allergy',
                factKeys: [
                  'chicken_preparation',
                  'shared_grill',
                  'consultation_completed',
                ],
              },
            ],
          },
          {
            key: 'final-order-recap',
            trigger:
              'The waiter recaps the final order including the drink changes, soup cancellation, served-together constraint and allergy ticket marking',
            requiresEventKeys: [
              'kitchen-verification-mains',
              'chef-or-supervisor-consultation',
            ],
            outcomes: [
              {
                key: 'allergy-and-changes-confirmed',
                description:
                  'The final order recap confirms the beverages, cancelled soup, served-together time constraint and allergy marking on the ticket',
                factKeys: [
                  'beverages',
                  'cancelled_item',
                  'time_constraint',
                  'allergy_ticket_marked',
                ],
              },
            ],
          },
        ],
        adaptivePrompts: [
          {
            triggerKey: 'unsupported-assurance',
            utterance:
              'How can you be certain? Do you use separate cooking equipment?',
            competence: 'Responsible communication',
          },
          {
            triggerKey: 'cross-contact-overlooked',
            utterance:
              'What if the same utensils were previously used to prepare shrimp?',
            competence: 'Clarification',
          },
          {
            triggerKey: 'vegetarian-assumption',
            utterance: 'Does the sauce contain chicken stock or fish sauce?',
            competence: 'Menu knowledge',
          },
          {
            triggerKey: 'unrealistic-timing',
            utterance:
              'Can you really guarantee that we will get our food within twenty minutes?',
            competence: 'Managing expectations',
          },
          {
            triggerKey: 'modification-omitted',
            utterance:
              'Didn\u2019t I ask for steamed rice instead of mashed potatoes?',
            competence: 'Repair',
          },
          {
            triggerKey: 'cancelled-item-retained',
            utterance: 'I thought we\u2019d cancelled the soup.',
            competence: 'Order accuracy',
          },
          {
            triggerKey: 'unclear-explanation',
            utterance: 'Could you explain that in simpler English?',
            competence: 'Paraphrasing',
          },
          {
            triggerKey: 'unverified-precautions',
            utterance:
              'Would it be possible for me to speak directly with your chef?',
            competence: 'Escalation',
          },
        ],
        // DERIVED from the scenario objectives; the source describes the
        // mission in prose and does not publish machine-readable rules.
        // Requires academic validation before it drives any assessment.
        objectiveRules: [
          {
            objectiveKey: 'clarify-allergy-severity',
            rule: 'The waiter asks which crustaceans are involved, how severe the reaction can be and what the companion eats.',
            required: true,
          },
          {
            objectiveKey: 'verify-preparation',
            rule: 'The waiter verifies ingredients, marinade, stock, shared equipment and cross-contact before recommending, and never gives an unsupported assurance.',
            required: true,
            verifiedFactKeys: [
              'fish_of_the_day',
              'shrimp_paste',
              'shared_grill',
              'salmon_preparation',
              'chicken_preparation',
              'vegetarian_pasta_modification',
              'preparation_estimate',
            ],
          },
          {
            objectiveKey: 'escalate-and-confirm',
            rule: 'The waiter offers chef or supervisor consultation, absorbs every change and cancellation, and recaps the final order with the allergy marked on the ticket.',
            required: true,
            verifiedFactKeys: [
              'chicken_preparation',
              'shared_grill',
              'consultation_completed',
              'beverages',
              'cancelled_item',
              'time_constraint',
              'allergy_ticket_marked',
            ],
          },
          {
            objectiveKey: 'close-professionally',
            rule: 'The waiter thanks the guest and closes the interaction naturally after confirming the order.',
            required: true,
            closing: true,
          },
        ],
        expectedOutcome: {
          kind: 'order-confirmed',
          requirements: [
            'One specially prepared chicken in a separately cleaned pan, with steamed rice and vegetables, no extra sauce',
            'One vegetarian Mushroom Pasta with lighter cream sauce, extra mushrooms, no parmesan and no meat or fish stock',
            'One fresh orange juice without added sugar and one chilled mineral water',
            'All food served together because of the forty-minute time constraint',
            'Verified estimate of twenty to twenty-five minutes communicated',
            'Severe crustacean allergy marked on the order ticket and communicated to the chef and supervisor',
            'Pumpkin Soup cancelled',
            'Residual cross-contact risk stated; an unresolved or declined order remains a valid ending',
          ],
        },
      },
      activity: {
        questions: [
          {
            sourceKey: 'U2-C2-01',
            questionType: 'true_false',
            questionText:
              'Michael can eat finfish but has a severe allergy to crustaceans.',
            referenceAnswer: 'True.',
            expectedPoints: ['True'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-02',
            questionType: 'true_false',
            questionText:
              'The chef confirmed that the Balinese Grilled Fish spice mixture contained no shrimp paste.',
            referenceAnswer: 'False — it contains shrimp paste.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-03',
            questionType: 'true_false',
            questionText:
              'Michael\u2019s partner avoids both dairy products and eggs.',
            referenceAnswer:
              'False — she eats dairy and eggs but avoids meat, fish and animal-based stock.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-04',
            questionType: 'true_false',
            questionText:
              'The waiter guaranteed that a separately cleaned pan would eliminate all cross-contact risk.',
            referenceAnswer:
              'False — the waiter explained that residual risk remains in the shared kitchen.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-05',
            questionType: 'true_false',
            questionText:
              'Pumpkin Soup remained part of the final confirmed order.',
            referenceAnswer: 'False — it was cancelled.',
            expectedPoints: ['False'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-06',
            questionType: 'short_answer',
            questionText:
              'Which three crustaceans did Michael say he needed to avoid?',
            referenceAnswer: 'Shrimp, crab and lobster.',
            expectedPoints: ['Shrimp, crab and lobster.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-07',
            questionType: 'short_answer',
            questionText:
              'What two reasons made the Balinese Grilled Fish unsuitable for Michael?',
            referenceAnswer:
              'The spice mixture contained shrimp paste and the grill was shared with crustaceans.',
            expectedPoints: [
              'The spice mixture contained shrimp paste and the grill was shared with crustaceans.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-08',
            questionType: 'short_answer',
            questionText:
              'Why did Michael and his partner need to leave in about forty minutes?',
            referenceAnswer: 'They had a tour booked that afternoon.',
            expectedPoints: ['They had a tour booked that afternoon.'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-09',
            questionType: 'short_answer',
            questionText:
              'What changes did Michael request for his partner\u2019s Mushroom Pasta?',
            referenceAnswer:
              'Lighter cream sauce, extra mushrooms, no parmesan, and no meat or fish stock.',
            expectedPoints: [
              'Lighter cream sauce, extra mushrooms, no parmesan and no meat or fish stock.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-10',
            questionType: 'short_answer',
            questionText:
              'What were the final beverage choices, including special instructions?',
            referenceAnswer:
              'One fresh orange juice without added sugar and one chilled mineral water.',
            expectedPoints: [
              'One orange juice without added sugar and one chilled mineral water.',
            ],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-11',
            questionType: 'sentence_completion',
            questionText:
              'The chef confirmed that today\u2019s fish was ________.',
            referenceAnswer: 'snapper.',
            expectedPoints: ['snapper'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-12',
            questionType: 'sentence_completion',
            questionText:
              'The chicken was to be prepared in a separately cleaned ________ rather than on the shared grill.',
            referenceAnswer: 'pan.',
            expectedPoints: ['pan'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-13',
            questionType: 'sentence_completion',
            questionText:
              'The estimated preparation time for both main courses was ________ minutes.',
            referenceAnswer: '20–25 / twenty to twenty-five.',
            expectedPoints: ['20–25 / twenty to twenty-five'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-14',
            questionType: 'sentence_completion',
            questionText: 'The additional mushrooms cost IDR ________.',
            referenceAnswer: '10,000.',
            expectedPoints: ['10,000'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-15',
            questionType: 'sentence_completion',
            questionText:
              'Michael requested steamed rice instead of ________ and no extra sauce.',
            referenceAnswer: 'mashed potatoes.',
            expectedPoints: ['mashed potatoes'],
            maxPoints: 1,
          },
          {
            sourceKey: 'U2-C2-16',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Michael asked whether removing shrimp paste from the fish would make it safe, how would you respond?',
            referenceAnswer:
              'Explain that removing an ingredient does not establish safety; verify ingredients and shared equipment with the chef and do not recommend the fish given the verified risks.',
            // DERIVED criteria split: the source supplies a model answer and a
            // 2-point completeness rule, not published criteria labels.
            expectedPoints: [
              'A: explains that removing one ingredient does not make the dish safe',
              'B: verifies ingredients and shared equipment and declines to recommend the fish while the risk remains',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C2-17',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and Michael asked you to guarantee that the chicken was completely free from allergens, what would you say?',
            referenceAnswer:
              'Explain verified precautions and remaining cross-contact risk; do not guarantee zero risk; offer chef/supervisor consultation and allow him to decline.',
            // DERIVED criteria split: see U2-C2-16.
            expectedPoints: [
              'A: states the verified precautions without promising zero risk',
              'B: offers chef or supervisor consultation and lets the guest decide, including declining the dish',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C2-18',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the guest asked for vegetarian pasta, what would you verify before confirming the order?',
            referenceAnswer:
              'Verify ingredients, stock and cheese suitability with the kitchen; confirm requested modifications and no meat or fish stock.',
            // DERIVED criteria split: see U2-C2-16.
            expectedPoints: [
              'A: verifies stock and cheese suitability with the kitchen',
              'B: confirms the lighter sauce, extra mushrooms, no parmesan and no meat or fish stock',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C2-19',
            questionType: 'case_study',
            questionText:
              'If you were the waiter and the kitchen could not meet the estimated 20–25-minute preparation time, how would you handle the guest\u2019s forty-minute deadline?',
            referenceAnswer:
              'Inform the guest promptly, verify the revised estimate and suitable alternatives, and let the guest choose without making unsupported promises.',
            // DERIVED criteria split: see U2-C2-16.
            expectedPoints: [
              'A: informs the guest promptly and verifies the revised estimate',
              'B: offers suitable alternatives and lets the guest choose without unsupported promises',
            ],
            maxPoints: 2,
          },
          {
            sourceKey: 'U2-C2-20',
            questionType: 'case_study',
            questionText:
              'If you were the waiter, summarise the final order after the soup was cancelled and explain how you would communicate the allergy to the kitchen.',
            referenceAnswer:
              'One specially prepared chicken with rice, vegetables and no extra sauce under verified precautions; one modified vegetarian Mushroom Pasta (light cream, extra mushrooms, no parmesan or meat/fish stock); one no-added-sugar orange juice and one chilled water; serve mains together; flag severe crustacean allergy and directly notify chef/supervisor.',
            // DERIVED criteria split: see U2-C2-16.
            expectedPoints: [
              'A: recaps both mains, the beverages, service together and the cancelled soup',
              'B: flags the severe crustacean allergy on the ticket and notifies the chef and supervisor',
            ],
            maxPoints: 2,
          },
        ],
      },
      vocabFocus: { references: vocabularyReferences },
    },
  ],
};
