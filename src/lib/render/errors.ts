/** The text makes more sounds than the model takes. kokoro-js would cut it off without a word. */
export class TooLongForModel extends Error {
  override name = 'TooLongForModel';
}

/** The model or a voice didn't arrive. That says nothing about the device. */
export class DownloadFailed extends Error {
  override name = 'DownloadFailed';
}
