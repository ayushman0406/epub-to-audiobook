import { createPartEncoder } from '../lib/audio/encode';
import { createRenderService } from '../lib/render/render-service';
import { openJobStore } from '../lib/store/opfs-store';
import { loadKokoro } from '../lib/tts/kokoro';

const answer = createRenderService({
  loadVoice: (device, onProgress) => loadKokoro(device, { voiceBaseUrl: '/kokoro/voices', onProgress }),
  openStore: () => openJobStore('worker'),
  createEncoder: createPartEncoder,
}, (reply, transfer = []) => self.postMessage(reply, { transfer }));

self.addEventListener('message', ({ data }) => answer(data));
