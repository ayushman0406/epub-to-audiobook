interface Disk { quota: number; whenFull: 'throw' | 'write less'; root?: FakeFolder }

const size = (entry: FakeFile | FakeFolder): number =>
  (entry instanceof FakeFile ? entry.bytes.length : [...entry.children.values()].reduce((sum, child) => sum + size(child), 0));

const isOpen = (entry: FakeFile | FakeFolder): boolean => (entry instanceof FakeFile ? entry.isOpen : [...entry.children.values()].some(isOpen));

class FakeFile {
  readonly kind = 'file';
  bytes = new Uint8Array();
  isOpen = false;
  constructor(readonly name: string, readonly disk: Disk) {}

  async getFile() {
    return new File([this.bytes.slice()], this.name);
  }

  async createSyncAccessHandle() {
    if (this.isOpen) throw new DOMException('The file is open already.', 'NoModificationAllowedError');
    this.isOpen = true;
    let cursor = 0;
    return {
      truncate: (length: number) => {
        const kept = this.bytes.subarray(0, length);
        this.bytes = new Uint8Array(length);
        this.bytes.set(kept);
        cursor = Math.min(cursor, length);
      },
      write: (data: Uint8Array) => {
        const room = this.disk.quota - size(this.disk.root!);
        if (data.length > room && this.disk.whenFull === 'throw') throw new DOMException('No space.', 'QuotaExceededError');
        const written = data.slice(0, room);
        const bytes = new Uint8Array(Math.max(this.bytes.length, cursor + written.length));
        bytes.set(this.bytes);
        bytes.set(written, cursor);
        this.bytes = bytes;
        cursor += written.length;
        return written.length;
      },
      flush: () => {},
      close: () => {
        this.isOpen = false;
      },
    };
  }
}

class FakeFolder {
  readonly kind = 'directory';
  readonly children = new Map<string, FakeFile | FakeFolder>();
  constructor(readonly name: string, readonly disk: Disk) {}

  #get<T extends FakeFile | FakeFolder>(name: string, Kind: new (name: string, disk: Disk) => T, { create = false } = {}): T {
    const child = this.children.get(name) ?? (create ? new Kind(name, this.disk) : undefined);
    if (!child) throw new DOMException(`There is no ${name}.`, 'NotFoundError');
    if (!(child instanceof Kind)) throw new DOMException(`${name} is something else.`, 'TypeMismatchError');
    this.children.set(name, child);
    return child;
  }

  async getFileHandle(name: string, options?: { create?: boolean }) {
    return this.#get(name, FakeFile, options);
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }) {
    return this.#get(name, FakeFolder, options);
  }

  async removeEntry(name: string, { recursive = false } = {}) {
    const child = this.children.get(name);
    if (!child) throw new DOMException(`There is no ${name}.`, 'NotFoundError');
    if (child instanceof FakeFolder && child.children.size > 0 && !recursive) throw new DOMException(`${name} isn't empty.`, 'InvalidModificationError');
    if (isOpen(child)) throw new DOMException(`${name} is in use.`, 'NoModificationAllowedError');
    this.children.delete(name);
  }

  async* entries() {
    yield* [...this.children].reverse();
  }
}

/** The browser's private file system, in memory. It takes `quota` bytes. Once full, browsers either throw or write less than they were given. */
export function fakeOpfs(options: Partial<Omit<Disk, 'root'>> = {}): FileSystemDirectoryHandle {
  const disk: Disk = { quota: Infinity, whenFull: 'throw', ...options };
  disk.root = new FakeFolder('', disk);
  return disk.root as unknown as FileSystemDirectoryHandle;
}
