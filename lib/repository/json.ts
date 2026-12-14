import 'server-only';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { MemoryRepository, createSeedState, type StoreState } from './memory';

export class JsonFileRepository extends MemoryRepository {
  private readonly filePath: string;

  constructor(filePath: string) {
    super(loadOrCreate(filePath));
    this.filePath = filePath;
  }

  private persist() {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  override async saveUser(user: Parameters<MemoryRepository['saveUser']>[0]) {
    const res = await super.saveUser(user);
    this.persist();
    return res;
  }

  override async saveMission(mission: Parameters<MemoryRepository['saveMission']>[0]) {
    const res = await super.saveMission(mission);
    this.persist();
    return res;
  }

  override async saveClip(clip: Parameters<MemoryRepository['saveClip']>[0]) {
    const res = await super.saveClip(clip);
    this.persist();
    return res;
  }

  override async deleteClip(id: string) {
    await super.deleteClip(id);
    this.persist();
  }

  override async savePayment(record: Parameters<MemoryRepository['savePayment']>[0]) {
    const res = await super.savePayment(record);
    this.persist();
    return res;
  }

  override async addLedgerEntry(entry: Parameters<MemoryRepository['addLedgerEntry']>[0]) {
    const res = await super.addLedgerEntry(entry);
    this.persist();
    return res;
  }
}

function loadOrCreate(filePath: string): StoreState {
  if (existsSync(filePath)) {
    try {
      const raw = readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && parsed.missions && parsed.clips) return parsed;
    } catch {
      /* fallback to seed */
    }
  }
  const seed = createSeedState();
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(seed, null, 2), 'utf8');
  return seed;
}
