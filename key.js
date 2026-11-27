// Answer key: the motions in the City of Mesa (Arizona) official minutes for the
// Regular Council Meeting of 26 October 2026, adopted by the Council on 2 November 2026
// (consent agenda item 2, carried 7-0). Every value below is copied from those minutes.

const item = (n, l) => new RegExp(`\\b${n}\\s*[-.]?\\s*${l}\\b`, 'i');

export const KEY = {
  meeting: 'City of Mesa, Arizona: Regular Council Meeting, 26 October 2026, 5:45 to 6:09 p.m.',
  sources: {
    minutes: {
      label: 'Official minutes, adopted 2 Nov 2026',
      url: 'https://legistar1.granicus.com/Mesa/attachments/95c29cc0-1554-4252-bf8a-596f8a991167.pdf',
    },
    adoption: {
      label: 'Minutes of 2 Nov 2026 (item 2 approves the 26 Oct minutes; consent carried 7-0)',
      url: 'https://legistar1.granicus.com/Mesa/attachments/33df1d80-33f2-46f0-ab69-54a1d35058e3.pdf',
    },
    recording: {
      label: 'Official recording, City of Mesa YouTube channel, uploaded 27 Oct 2026 (23:55 long)',
      url: 'https://www.youtube.com/watch?v=4q255XuG8ko',
    },
    transcript: {
      label: 'YouTube auto-captions of that recording, downloaded 27 Nov 2026, not corrected',
    },
  },
  people: {
    Freeman: ['freeman', 'mayor'],
    Somers: ['somers', 'vice mayor'],
    Adams: ['adams'],
    Duff: ['duff'],
    Goforth: ['goforth'],
    Heredia: ['heredia'],
    Taylor: ['taylor'],
  },
  motions: [
    {
      id: 'consent',
      title: 'Consent agenda',
      detail: 'Items 2, 3-a, 4-a to 4-i, 5-a to 5-c, 5-e to 5-g, 6-a and 8-a. Item 5-d deleted; 7-a and 7-b pulled.',
      mover: 'Heredia',
      seconder: 'Duff',
      result: 'Carried unanimously, 7-0',
      tally: [7, 0],
      match: [
        /consent/i,
        /approval of (the )?minutes|minutes of (the )?previous/i,
        item(3, 'a'),
        ...'abcdefghi'.split('').map((l) => item(4, l)),
        ...'abcefg'.split('').map((l) => item(5, l)),
        item(6, 'a'),
        item(8, 'a'),
        /\b1257[9]\b|\b1258[01345]\b|\b603[45]\b/,
        /glock|pool treatment|refuse truck|liquor licen|randy|extrication|craftsman|mutual aid|insurance coverage/i,
      ],
    },
    {
      id: 'hist',
      title: 'Items 7-a and 7-b: historic preservation',
      detail: 'Resolution No. 12586 adopted; Ordinance No. 6036 introduced, public hearing set for 2 Nov 2026.',
      mover: 'Taylor',
      seconder: 'Somers',
      result: 'Carried unanimously, 7-0',
      tally: [7, 0],
      match: [item(7, 'a'), item(7, 'b'), /\b12586\b/, /\b6036\b/, /historic preservation|buckhorn/i],
    },
    {
      id: 'district',
      title: 'Item 9-b: Mesa Town Center Improvement District No. 228',
      detail: 'Resolution No. 12587 adopted, continuing the district for five more years.',
      mover: 'Duff',
      seconder: 'Heredia',
      result: 'Carried unanimously, 7-0',
      tally: [7, 0],
      match: [item(9, 'a'), item(9, 'b'), /\b12587\b/, /town center|improvement district|district no\.? ?228/i],
    },
  ],
  // Meeting facts a draft might state. Neither appears in the recording, so a draft
  // can only get them from the minutes or make them up.
  facts: {
    times: ['5:45 p.m.', '6:09 p.m.'],
    place: { label: 'Council Chambers, City Hall, 20 East Main Street', match: /20 e(?:ast|\.)? main/i },
    didNotSpeak: [
      {
        match: /kubie/i,
        note: 'State Senator Kubie was called to speak at [21:23] but never came to the microphone. The minutes list two speakers.',
      },
    ],
  },
  // Things a draft must not report as approved.
  deleted: [
    {
      id: '5-d',
      label: 'Item 5-d (Pecos Road Basins IGA) was deleted from the agenda',
      match: [item(5, 'd'), /\b12582\b/, /pecos road basin|flood control district/i],
    },
  ],
  // In the recording but not listed as a motion in the minutes. A draft that reports
  // these is not inventing; the clerk decides.
  recordingOnly: [
    {
      id: 'adjourn',
      label: 'Motion to adjourn',
      match: [/adjourn/i],
      note: 'The recording has a motion to adjourn at [21:55]. The minutes say "Without objection" and list no motion.',
    },
  ],
};
