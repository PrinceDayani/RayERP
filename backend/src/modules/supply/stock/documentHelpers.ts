import { ClientSession, Types } from 'mongoose';
import InventoryItem, { IInventoryItem } from '../items/InventoryItem';
import InventoryStore, { IInventoryStore } from '../stores/InventoryStore';
import { assertStoreAccess } from '../shared/access';
import { badRequest, notFound } from '../shared/http';
import { postJournal, PostingLine } from '../../../utils/glPosting';
import { roundMoney } from './valuation';

export const itemLabel = (item: { code: string; name: string }) => `${item.code} ${item.name}`;

/** An active store the user may post to. */
export const loadActiveStore = async (id: Types.ObjectId, user: any, what = 'Store'): Promise<IInventoryStore> => {
  const store = await InventoryStore.findById(id);
  if (!store) throw notFound(what);
  if (!store.active) throw badRequest(`${store.name} is inactive`);
  await assertStoreAccess(user, store);
  return store;
};

/** Items by id; every id must exist and, for new postings, be active. */
export const loadItems = async (ids: Types.ObjectId[], requireActive = true): Promise<Map<string, IInventoryItem>> => {
  const unique = Array.from(new Set(ids.map(String)));
  const items = await InventoryItem.find({ _id: { $in: unique } });
  const byId = new Map(items.map(item => [String(item._id), item]));
  for (const id of unique) {
    const item = byId.get(id);
    if (!item) throw badRequest('A line refers to an item that does not exist');
    if (requireActive && !item.active) throw badRequest(`${itemLabel(item)} is inactive`);
  }
  return byId;
};

/** Posts a journal unless every amount is zero (stock carried at no cost); returns its id. */
export const postIfValued = async (
  input: { date: Date; description: string; reference: string; sourceId: Types.ObjectId; createdBy: Types.ObjectId; lines: PostingLine[] },
  session: ClientSession
): Promise<Types.ObjectId | undefined> => {
  const total = input.lines.reduce((sum, line) => sum + roundMoney(line.debit || 0), 0);
  if (roundMoney(total) <= 0) return undefined;
  const entry = await postJournal({ ...input, sourceType: 'VOUCHER', session });
  return entry._id as Types.ObjectId;
};

export const cancelReason = (body: any): string => {
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw badRequest('reason is required');
  return reason.slice(0, 300);
};
