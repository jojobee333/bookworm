/**
 * Pure in-memory repository — no native bindings required.
 * Used as a fallback when better-sqlite3 is not compiled.
 * Data is lost on app restart.
 */
import type { IRepository } from '../../src/types/ports.js'
import type { Book, ReadingPosition } from '../../src/types/bookworm.js'

function makeStore<T, ID extends string | number>(): IRepository<T, ID> {
  const map = new Map<ID, T>()
  const idOf = (e: T): ID => (e as Record<string, unknown>)['id'] as ID
  return {
    findById: (id) => map.get(id) ?? null,
    findAll: () => Array.from(map.values()),
    save: (entity) => { map.set(idOf(entity), entity) },
    delete: (id) => { map.delete(id) }
  }
}

export class InMemoryRepository {
  readonly books: IRepository<Book, string> = makeStore<Book, string>()

  readonly positions: IRepository<ReadingPosition, string> & {
    findByBookId(bookId: string): ReadingPosition | null
  } = {
    ...makeStore<ReadingPosition, string>(),
    findByBookId: (bookId) => {
      return this.positions.findAll().find(p => p.bookId === bookId) ?? null
    }
  }

  private readonly settings = new Map<string, string>()

  getSetting(key: string): string | null {
    return this.settings.get(key) ?? null
  }

  setSetting(key: string, value: string): void {
    this.settings.set(key, value)
  }

  close(): void { /* no-op */ }
}
