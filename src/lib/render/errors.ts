/** The text makes more sounds than the model takes. kokoro-js would cut it off without a word. */
export class TooLongForModel extends Error {
  override name = 'TooLongForModel';
}
