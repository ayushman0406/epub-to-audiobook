import { expect, test } from 'vitest';
import { ADSENSE, MODEL_ID, MODEL_REVISION } from '../src/config';

test('pins the model and leaves ads off', () => {
  expect(MODEL_ID).toBe('onnx-community/Kokoro-82M-v1.0-ONNX');
  expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
  expect(ADSENSE.client).toBe('');
});
