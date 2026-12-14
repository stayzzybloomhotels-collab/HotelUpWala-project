import mongoose from 'mongoose';

const otaProviderSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 40 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  enabled: { type: Boolean, default: false },
  baseUrl: { type: String, trim: true, maxlength: 500 },
  authMode: { type: String, enum: ['none', 'api_key', 'oauth2'], default: 'api_key' },
  apiKeyEnc: String,
  apiSecretEnc: String,
  webhookSecretEnc: String,
  status: { type: String, enum: ['draft', 'configured', 'disabled'], default: 'draft' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

otaProviderSchema.set('toJSON', {
  transform: (_d, r) => {
    r.hasApiKey = Boolean(r.apiKeyEnc);
    r.hasApiSecret = Boolean(r.apiSecretEnc);
    r.hasWebhookSecret = Boolean(r.webhookSecretEnc);
    delete r.__v;
    delete r.apiKeyEnc;
    delete r.apiSecretEnc;
    delete r.webhookSecretEnc;
    return r;
  },
});

export default mongoose.model('OTAProvider', otaProviderSchema);
