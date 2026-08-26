import mongoose from 'mongoose';

const roleSchema = new mongoose.Schema(
  {
    organisation: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    permissions: { type: [String], default: [] },
    // Each organisation's seeded Super Admin role: cannot be edited or deleted, so
    // every organisation keeps an account type that manages users/roles only.
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true }
);

roleSchema.index({ organisation: 1, name: 1 }, { unique: true });

export default mongoose.model('Role', roleSchema);
