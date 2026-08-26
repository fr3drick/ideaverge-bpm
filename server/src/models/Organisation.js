import mongoose from 'mongoose';

export const ORGANISATION_STATUSES = ['pending', 'approved', 'rejected'];

const organisationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    // Stable machine identifier, e.g. "northwind-trading" (future subdomain use).
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(-[a-z0-9]+)*$/,
    },
    contactEmail: { type: String, default: '' },
    // Details a self-onboarding organisation supplies so the platform has enough to
    // review the application. All optional — a platform-created organisation has none.
    contactPhone: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    country: { type: String, default: '' },
    website: { type: String, default: '' },
    staffCount: { type: Number, default: null },

    /**
     * Review state, distinct from `active`.
     *
     * An organisation created by the platform is `approved` from birth (the default,
     * which also leaves every existing row correct). An organisation that signed
     * itself up starts `pending`: its Super Admin can sign in — they need to
     * be told why nothing works yet — but `requireAuth` blocks every
     * organisation-scoped endpoint until a platform admin approves it.
     */
    status: { type: String, enum: ORGANISATION_STATUSES, default: 'approved', index: true },
    rejectionReason: { type: String, default: '' },
    submittedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // True when the organisation arrived through public signup rather than the console.
    selfSignup: { type: Boolean, default: false },

    // Deactivating an organisation locks out all of its users without deleting data.
    // Orthogonal to `status`: suspension is what a platform admin does to a
    // organisation it already approved.
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Organisation', organisationSchema);
