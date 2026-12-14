import { describe, expect, it } from 'vitest';
import { toSpeechText } from '../../src/lib/speech/normalize';

const p = (text: string) => toSpeechText(text, 'paragraph');
const h = (text: string) => toSpeechText(text, 'heading');
const says = (rows: [string, string][], speak = p) => it.each(rows)('%s → %s', (text, spoken) => expect(speak(text)).toBe(spoken));

describe('abbreviations', () => {
  says([
    ['Mr. Smith and Mrs. Jones met Dr. Watson.', 'Mister Smith and Missus Jones met Doctor Watson.'],
    ['He lived on Baker St. near St. Paul’s.', 'He lived on Baker Street near Saint Paul\'s.'],
    ['See No. 5, p. 12 and pp. 14–16.', 'See Number 5, page 12 and pages 14 to 16.'],
    ['Cats vs. dogs, e.g. Rex, i.e. a dog.', 'Cats versus dogs, for example Rex, that is a dog.'],
    ['Fig. 3 in Ch. 2 of Vol. 1', 'Figure 3 in Chapter 2 of Volume 1'],
    ['Figs. 3 and 4 in vols. 1 and 2, nos. 5–6', 'Figures 3 and 4 in volumes 1 and 2, numbers 5 to 6'],
    ['E.g., this. I.e. that.', 'For example, this. That is that.'],
    ['Ms. Green, Prof. Plum, Col. Mustard and Rev. Peacock', 'Mizz Green, Professor Plum, Colonel Mustard and Reverend Peacock'],
    ['Lt. Dan and Sgt. Pepper climbed Mt. Everest.', 'Lieutenant Dan and Sergeant Pepper climbed Mount Everest.'],
    ['On Jan. 5, Sep. 3 and Sept. 11', 'On January 5, September 3 and September 11'],
    ['Along 42nd St. to the park', 'Along forty-second Street to the park'],
    ['born c. 1750, died ca. 1800, as c. 22 says', 'born circa seventeen fifty, died circa eighteen hundred, as c. 22 says'],
    ['Roe v. Wade', 'Roe versus Wade'],
    ['She has a Ph.D. in physics.', 'She has a PhD in physics.'],
    ['We’re #1!', 'We\'re number 1!'],
    ['Mme. Bovary met Insp. Lestrade on Fifth Ave. near Sunset Blvd.', 'Madame Bovary met Inspector Lestrade on Fifth Avenue near Sunset Boulevard.'],
    ['Prof Plum, Lt Dan and Sammy Davis Jr of Apt. 5, Baker St', 'Professor Plum, Lieutenant Dan and Sammy Davis Junior of Apartment 5, Baker Street'],
    ['Messrs. Smith and Jones, Lt. O’Brien and John Smith, Esq.', 'Messrs Smith and Jones, Lieutenant O\'Brien and John Smith, Esquire.'],
    ['Approx. 9 films by Warner Bros. in all', 'Approximately 9 films by Warner Brothers in all'],
    ['We left Warner Bros. Then the govt. called.', 'We left Warner Brothers. Then the government called.'],
  ]);

  describe('keeps the full stop of one that ends its sentence', () => {
    says([
      ['He lived on Baker St. Then he moved.', 'He lived on Baker Street. Then he moved.'],
      ['He lived on Baker St.', 'He lived on Baker Street.'],
      ['Sammy Davis Jr. sang. So did Sammy Davis Sr. They were good.', 'Sammy Davis Junior sang. So did Sammy Davis Senior. They were good.'],
      ['We ate at 7 p.m. The soup was cold.', 'We ate at seven p m. The soup was cold.'],
      ['“We eat at 7 p.m.”', '"We eat at seven p m."'],
    ]);
  });

  describe('drops a full stop that can’t end a sentence', () => {
    says([
      ['Eggs, milk, etc. and so on, of Acme Inc., which', 'Eggs, milk, etc and so on, of Acme Inc, which'],
      ['Acme Corp. of Ohio, Smith & Co. of York and Lee et al. agree.', 'Acme Corp of Ohio, Smith & Co of York and Lee et al agree.'],
      ['She typed, “ok. see you at 5. bye.”', 'She typed, "ok. see you at 5. bye."'],
      ['the U.S. army. WAIT. WHAT?', 'the U.S. army. wait. what?'],
    ]);
  });

  describe('leaves words that only look like one', () => {
    says([
      ['No. I won’t.', 'No. I won\'t.'],
      ['a rep. A col.', 'a rep. A col.'],
      ['Gen Z and Gen X', 'Gen Z and Gen X'],
      ['He ate a fig. Eve laughed.', 'He ate a fig. Eve laughed.'],
      ['I saw Jan. She said no. Civil war came. Read Luke v. 3 now.', 'I saw Jan. She said no. Civil war came. Read Luke v. 3 now.'],
      ['Stop. Start.', 'Stop. Start.'],
    ]);
  });
});

describe('initials', () => {
  says([
    ['J. K. Rowling, A. Lincoln and J.R.R. Tolkien', 'J K Rowling, A-Lincoln and J-R-R Tolkien'],
    ['George W. Bush joined the U.S. Army.', 'George W Bush joined the U-S Army.'],
    ['In A.D. 79, or AD 79, the U.S. did not exist.', 'In A-D 79, or A-D 79, the U.S. did not exist.'],
    ['In A. D. 79. From 300 B. C. to 200 B.C. The end.', 'In A-D 79. From 300 B-C to 200 B-C. The end.'],
    ['P. V. Smith', 'P V Smith'],
    ['“T. S. Eliot,” he said.', '"T S Eliot," he said.'],
    ['J. Edgar Hoover', 'J Edgar Hoover'], ['the book V. S. Naipaul wrote', 'the book V S Naipaul wrote'], ['In part V I ask why. See part v c. 4', 'In part 5 I ask why. See part 5 c. 4'],
    ['Edna J. O’Brien', 'Edna J O\'Brien'],
    ['I. M. Pei', 'I M Pei'],
    ['So did I. Harry laughed. He took vitamin C. Doctors shrugged.', 'So did I. Harry laughed. He took vitamin C. Doctors shrugged.'],
    ['He left the U.S. The rest stayed. That was plan B. Then it rained.', 'He left the U.S. The rest stayed. That was plan B. Then it rained.'],
    ['B. Leasing the Software', 'B. Leasing the Software'],
  ]);
});

describe('Roman numerals', () => {
  describe('in headings', () => {
    says([
      ['Chapter XIV', 'Chapter 14'], ['XIV. The Storm', '14. The Storm'], ['IV', '4'], ['I', '1'], ['I. The Storm', '1. The Storm'], ['II The Storm', '2 The Storm'],
      ['I Remember', 'I Remember'], ['CHAPTER XIV', 'chapter 14'], ['CHAPTER L.', 'chapter 50.'], ['Act I', 'Act 1'], ['Part V: The End', 'Part 5: The End'],
      ['C. Results', 'C. Results'], ['Appendix C', 'Appendix C'], ['L', 'L'], ['MIX WELL', 'mix well'],
      ['V. Storms', '5. Storms'], ['V. S. Naipaul', 'V S Naipaul'],
      ['Act I Begins', 'Act 1 Begins'], ['Book V A New Life', 'Book 5 A New Life'], ['CV Advice', 'CV Advice'], ['CHAPTER V. Advice from a Cat', 'chapter 5. Advice from a Cat'], ['Book X. The Sea', 'Book 10. The Sea'], ['Section C. Results', 'Section C. Results'], ['Our Part I. Play', 'Our Part 1. Play'],
    ], h);
  });

  describe('in paragraphs', () => {
    says([
      ['Chapter XIV', 'Chapter 14'],
      ['Henry VIII and WORLD WAR II', 'Henry the eighth and world war 2'],
      ['Louis XIV’s wigs, Pope Pius XII and Elizabeth I.', 'Louis the fourteenth\'s wigs, Pope Pius the twelfth and Elizabeth the first.'],
      ['Rocky IV, Apollo XI and Super Bowl XLVIII', 'Rocky 4, Apollo 11 and Super Bowl 48'],
      ['See Part I of Book V and chapter iv.', 'See Part 1 of Book 5 and chapter 4.'],
      ['In World War I he served.', 'In World War 1 he served.'],
      ['She had an IV in her arm and an XL shirt.', 'She had an I-V in her arm and an XL shirt.'],
      ['This is the part I like. Before Henry I was lonely. Malcolm X knew.', 'This is the part I like. Before Henry I was lonely. Malcolm X knew.'],
      ['both (i) and (ii), (a), (b) and (c) in f(x)', 'both (1) and (2), (a), (b) and (c) in f(x)'],
      ['The Part I loved. The part I, as a child, played. After the War I, for one, left.',
        'The Part I loved. The part I, as a child, played. After the War I, for one, left.'],
      ['a film called XXX', 'a film called XXX'],
      ['KING HENRY VIII', 'king henry the eighth'],
      ['See Section XL', 'See Section 40'],
      ['Books I, II and III', 'Books 1, 2 and 3'],
      ['Frederick I., king of Prussia, and Louis XIII. of France', 'Frederick the first, king of Prussia, and Louis the thirteenth of France'],
      ['Chapters IV and V, Parts I–III, act V and vol. i. pages', 'Chapters 4 and 5, Parts 1 to 3, act 5 and volume 1 pages'],
      ['the books I and II, the books I read, Part I, I think', 'the books 1 and 2, the books I read, Part 1, I think'],
      ['Opus No. VIII, p. xii, pp. x–xi and Super Bowl XXX', 'Opus Number 8, page 12, pages 10 to 11 and Super Bowl 30'],
      ['from WWI to WWII', 'from World War 1 to World War 2'],
      ['Pope Adrian VI., King Alfred II and Fabius III., who ruled', 'Pope Adrian the sixth, King Alfred the second and Fabius 3, who ruled'],
      ['IV.', '4.'], ['XI. The man came.', '11. The man came.'], ['II The man came.', '2 The man came.'], ['IV fluids helped.', 'I-V fluids helped.'], ['V. Woolf came.', 'V Woolf came.'],
      ['George V. Higgins met Mark V. Hurd, Mark Li and Charles C. Dawes.', 'George V Higgins met Mark V Hurd, Mark Li and Charles C Dawes.'],
      ['In Part IV, Li came. The king said I, too, sang in The King And I.', 'In Part 4, Li came. The king said I, too, sang in The King And I.'],
    ]);
  });
});

describe('numbers', () => {
  says([
    ['In 1984, he was 39.', 'In nineteen eighty-four, he was 39.'],
    ['The 1960s, 2005 and 2026', 'The nineteen sixties, two thousand five and twenty twenty-six'],
    ['the 1900s, the 2010s, the ’60s and her 80s', 'the nineteen hundreds, the twenty tens, the sixties and her eighties'],
    ['the 21st, 2nd and 100th', 'the twenty-first, second and one hundredth'],
    ['a 19th-century house', 'a nineteenth-century house'],
    ['1,984 men, 1984.5, 19845 and 3.1415', '1,984 men, 1984.5, 19845 and 3.1415'],
    ['In 1066 nobody knew of CO2.', 'In ten sixty-six nobody knew of C-O 2.'],
    ['It cost $3.50, £20 and $1 million.', 'It cost three dollars and fifty cents, twenty pounds and one million dollars.'],
    ['$1, $0.99 and $1,250', 'one dollar, ninety-nine cents and one thousand two hundred fifty dollars'],
    ['£0.01, £3.02, €5.00, ¥500 and $2.5bn', 'one penny, three pounds and two pence, five euros, five hundred yen and two point five billion dollars'],
    ['US$5, A$20 and 50¢', 'five dollars, A twenty dollars and 50¢'],
    ['$3.5, $1.255, ¥5.5 and $911', 'three dollars and fifty cents, one point two five five dollars, five point five yen and nine hundred eleven dollars'],
    ['a $20 bill, a $5 million house, the $20 he owed and a $5 in change', 'a twenty dollar bill, a five million dollar house, the twenty dollars he owed and a five dollars in change'],
    ['$10–$20 or £5-10', 'ten dollars to twenty dollars or five pounds to 10'],
    ['45% and 3.5%', 'forty-five percent and three point five percent'],
    ['$1234567890123 and 1234567890123%', '1234567890123 dollars and 1234567890123 percent'],
    [`$${'9'.repeat(400)}`, `${'9'.repeat(400)} dollars`],
    ['10–20 % of them', '10 to twenty percent of them'],
    ['5%–10%', 'five percent to ten percent'],
    ['At 10:30, 7:05 p.m. and 10:00', 'At ten thirty, seven oh five p m and ten o\'clock'],
    ['10:00 a.m., 9am, 5 PM and 15:00', 'ten a-m, nine a-m, five p m and fifteen hundred'],
    ['9:30–11:00, at 16:9', 'nine thirty to eleven o\'clock, at 16:9'],
    ['24:00, in 10:30:45 and 1:02:30', 'twenty-four hundred, in 10:30:45 and 1:02:30'],
    ['From 1914–1918, ages 3-5', 'From nineteen fourteen to nineteen eighteen, ages 3 to 5'],
    ['ISBN 978-0-14-118776-1', 'isbn 978 0 14 118776 1'],
    ['Call 555-1234, (617) 555-0143, 1-800-555-0199 or 911.', 'Call 5 5 5, 1 2 3 4, 6 1 7, 5 5 5, 0 1 4 3, 1, 8 0 0, 5 5 5, 0 1 9 9 or 9 1 1.'],
    ['Call 555-1010, 867-0309 or 212-345-6789', 'Call 5 5 5, 1 0 1 0, 8 6 7, 0 3 0 9 or 2 1 2, 3 4 5, 6 7 8 9'],
    ['500-1000 people, pp. 997-1001, a 5-4 vote and ID 64-6221541', '500 to one thousand people, pages 997 to one thousand one, a 5 to 4 vote and ID 64 6221541'],
    ['5 km, 1 kg, 30 cm, 2 hrs, 6 ft. tall, 90 km/h and a 10 km run', '5 kilometers, 1 kilogram, 30 centimeters, 2 hours, 6 feet tall, 90 kilometers per hour and a 10 kilometer run'],
    ['He was 6 ft.', 'He was 6 feet.'],
    ['5 minutes, 3 seconds and 20 pounds', '5 minutes, 3 seconds and 20 pounds'],
    ['a 4x4', 'a 4 by 4'],
    ['at 10.30 a.m. on page 10.30', 'at ten thirty a-m on page 10.30'],
    ['300 BC, AD 79 and 1200 CE', '300 bc, A-D 79 and twelve hundred C-E'],
    ['Pompeii fell in 79 AD.', 'Pompeii fell in 79 A-D.'],
    ['1/2 a mile, 2 1/2 miles, 2½ miles and 3/4 of it', 'one half a mile, 2 and one half miles, 2 and ½ miles and three quarters of it'],
    ['5/8 of an inch, 1/10 and 2/3, but 6/8 time, 5/12 and 3/2', 'five eighths of an inch, one tenth and two thirds, but 6 8 time, 5 12 and 3 2'],
    ['9/11 and 24/7', '9 11 and 24 7'],
    ['-5 degrees', '-5 degrees'],
  ]);
});

describe('signs', () => {
  says([
    ['Studies agree [12]. Others differ [3–5].', 'Studies agree. Others differ.'],
    ['Both [1, 2] and [sic] stay', 'Both and [sic] stay'],
    ['Visit https://example.com/a or www.example.org.', 'Visit link or link.'],
    ['(see http://example.com/a_(b).html)', '(see link)'],
    ['“Hello,” she said -- quietly... ‘fine’. . .', '"Hello," she said—quietly… \'fine\'…'],
    ['He left – at last - and so did I . . . almost', 'He left—at last—and so did I… almost'],
    ['the London–Paris train, a well‑known one', 'the London-Paris train, a well-known one'],
    ['he/she and/or AC/DC in /usr/src, says the actor/director', 'he or she and or ac dc in /usr/src, says the actor/director'],
    ['(https:// www.example.com/legal) #MeToo', '(link) hashtag MeToo'],
    ['Bourne−Again, 5 − 3 = 2, −5 and so − well', 'Bourne-Again, 5 − 3 = 2, −5 and so—well'],
    ['the shell* and ~50 more', 'the shell and about 50 more'],
    ['3 * 4 = 12', '3 times 4 = 12'],
    ['ﬁne ﬂow, won\u00adderful', 'fine flow, wonderful'],
    ['Great 😀 day 👍🏽 for 👨‍👩‍👧 ❤️!', 'Great day for !'],
    ['  a\u00a0b \n c  ', 'a b c'],
    ['cafe\u0301', 'café'],
  ]);
});

describe('capitals', () => {
  says([
    ['IT WAS a cold day at the FBI and NASA', 'it was a cold day at the FBI and NASA'],
    ['A FAMISHED FOX saw GOD. “DON’T,” said O’BRIEN.', 'A famished fox saw god. "don\'t," said o\'brien.'],
    ['THE SHEPHERD-BOY', 'the shepherd-boy'],
    ['IT was dark. LET US GO.', 'it was dark. let us go.'],
    ['The US sent IT staff to LA. US law says so.', 'The US sent IT staff to LA. US law says so.'],
    ['THE US ARMY', 'the US army'],
    ['US troops came. TELL US now, IT MAN.', 'US troops came. tell us now, it man.'],
    ['Her IQ, the IRA and the GOP', 'Her I-Q, the I-R-A and the G-O-P'],
    ['TVs, MP3s and a PhD', 'TV\'s, MP3s and a PhD'],
    ['AT&T’s VIPs, the YMCA’s R&D, MI5 and an AK-47', 'A-T and T\'s V-I-P\'s, the Y-M-C-A\'s R&D, M-I 5 and an A-K 47'],
    ['ÉCOLE', 'école'],
  ]);
});

describe('nothing to say', () => {
  says([['', ''], ['   ', ''], ['😀', '']]);
});
