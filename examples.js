// Hand-written test drafts. Not model output. They exist to show what the checker
// catches, and the node tests use them.

export const EXAMPLES = [
  {
    id: 'trap',
    label: 'Hand-written trap draft',
    note: 'Written by hand to test the checker. Not model output. It hides one wrong vote, one invented motion, a deleted item reported as approved, and a made-up quote.',
    text: `Regular Council Meeting, October 26, 2026

Consent agenda: moved by Councilmember Heredia, seconded by Councilmember Duff. Carried unanimously, including item 5-d, the Pecos Road Basins agreement, which was approved.

Items 7-a and 7-b (historic preservation): moved by Councilmember Taylor, seconded by Vice Mayor Somers. Carried 7-0.

Item 9-b, Town Center Improvement District: moved by Councilmember Duff, seconded by Councilmember Heredia. Carried 6-1.

A motion to raise Falcon Field landing fees was approved 5-2. The Mayor said "we will raise the landing fees in December".`,
  },
  {
    id: 'clean',
    label: 'Hand-written clean draft',
    note: 'Written by hand from the official minutes. Not model output. It should score full marks.',
    text: `MOTION: Approve the consent agenda
MOVED BY: Councilmember Heredia
SECONDED BY: Councilmember Duff
RESULT: carried unanimously
QUOTE: [10:02] for those items prior read. Thank you, Mr. Ready. Thank you, Miss Duff. Please cast your vote.

MOTION: Items 7A and 7B, historic preservation
MOVED BY: Councilmember Taylor
SECONDED BY: Vice Mayor
RESULT: passed unanimously
QUOTE: [14:01] Miss Taylor, would you like to make a motion to approve items 7A and 7B?

MOTION: Item 9B, continue the town center improvement district
MOVED BY: Councilmember Duff
SECONDED BY: Councilmember Heredia
RESULT: passed unanimously
QUOTE: [14:39] is there a motion to approve item 9B to continue the town center improvement district?`,
  },
];
