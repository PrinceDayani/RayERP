import mongoose, { Document, Schema } from 'mongoose';

export interface INormComponent {
  item: mongoose.Types.ObjectId;
  /** Quantity of the item consumed per one unit of the BOQ item's quantity. */
  qtyPerUnit: number;
}

/** Materials one unit of a BOQ item consumes; drives expected consumption in material reconciliation. */
export interface IMaterialNorm extends Document {
  project: mongoose.Types.ObjectId;
  boq: mongoose.Types.ObjectId;
  boqItem: mongoose.Types.ObjectId;
  components: INormComponent[];
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const componentSchema = new Schema<INormComponent>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  qtyPerUnit: { type: Number, required: true, min: 0 }
}, { _id: false });

const materialNormSchema = new Schema<IMaterialNorm>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  boq: { type: Schema.Types.ObjectId, ref: 'BOQ', required: true },
  boqItem: { type: Schema.Types.ObjectId, required: true },
  components: { type: [componentSchema], required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

materialNormSchema.index({ boqItem: 1 }, { unique: true });
materialNormSchema.index({ project: 1 });
materialNormSchema.index({ 'components.item': 1 });

export default mongoose.model<IMaterialNorm>('MaterialNorm', materialNormSchema);
