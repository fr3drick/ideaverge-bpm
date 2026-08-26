import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Globally unique: the account's organisation is derived from the user record,
    // so sign-in needs no tenant picker.
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // null only for platform staff (isPlatformAdmin).
    organisation: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', default: null, index: true },
    // Platform admins onboard and suspend organisations; they hold no organisation role
    // and therefore no organisation permissions — they never see organisation data.
    isPlatformAdmin: { type: Boolean, default: false },
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Role',
      required: function () {
        return !this.isPlatformAdmin;
      },
    },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    // Stamped into every JWT. Bumping it invalidates tokens already issued,
    // so a password change or reset ends sessions elsewhere instead of
    // leaving a compromised one alive until it expires.
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true }
);

userSchema.methods.toProfile = function () {
  const role = this.role;
  const organisation = this.organisation;
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    active: this.active,
    mustChangePassword: this.mustChangePassword,
    isPlatformAdmin: this.isPlatformAdmin,
    createdAt: this.createdAt,
    organisation:
      organisation && organisation.name
        ? {
            id: organisation._id,
            name: organisation.name,
            slug: organisation.slug,
            active: organisation.active,
            // The client needs these to explain an organisation still awaiting
            // review, or one that was turned down.
            status: organisation.status,
            rejectionReason: organisation.rejectionReason || '',
            submittedAt: organisation.submittedAt,
          }
        : organisation,
    role:
      role && role.name
        ? { id: role._id, name: role.name, permissions: role.permissions, isSystem: role.isSystem }
        : role,
  };
};

export default mongoose.model('User', userSchema);
