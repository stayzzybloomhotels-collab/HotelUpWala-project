import AdminResourcePage from '../components/resources/AdminResourcePage.jsx';
import { adminService } from '../../../services/adminService.js';
import { reason } from '../utils/adminManagement.js';

const AUTH_MODES = [
  { value: 'api_key', label: 'API key' },
  { value: 'oauth2', label: 'OAuth 2.0' },
  { value: 'none', label: 'None' },
];

export function OTAPage() {
  const providerActions = [
    {
      label: 'Enable',
      confirm: true,
      disabled: (row) => row.enabled,
      run: (row) => adminService.updateOTAProvider(row._id || row.id, { enabled: true }),
    },
    {
      label: 'Disable',
      tone: 'danger',
      confirm: true,
      disabled: (row) => !row.enabled,
      run: (row) => adminService.updateOTAProvider(row._id || row.id, { enabled: false }),
    },
  ];

  const connectionActions = [
    {
      label: 'Approve',
      tone: 'success',
      confirm: true,
      confirmMessage: 'Approve this connection request? This records the approval only; no data is synced automatically.',
      disabled: (row) => row.status === 'connected',
      run: (row) => adminService.reviewOTAConnection(row._id || row.id, { status: 'connected' }),
    },
    {
      label: 'Reject',
      tone: 'danger',
      confirm: true,
      disabled: (row) => !['requested', 'suspended'].includes(row.status),
      run: (row) => {
        const note = reason('Reason for rejecting this connection');
        return note ? adminService.reviewOTAConnection(row._id || row.id, { status: 'rejected', reviewNote: note }) : false;
      },
    },
    {
      label: 'Suspend',
      tone: 'danger',
      confirm: true,
      disabled: (row) => row.status !== 'connected',
      run: (row) => {
        const note = reason('Reason for suspending this connection');
        return note ? adminService.reviewOTAConnection(row._id || row.id, { status: 'suspended', reviewNote: note }) : false;
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
      <AdminResourcePage
        title="OTA providers"
        subtitle="Register channel partners and store their credentials securely. Secrets are encrypted on the server and never shown again."
        fetcher={adminService.listOTAProviders}
        searchable={false}
        columns={[
          { key: 'code', label: 'Code' },
          { key: 'name', label: 'Provider' },
          { key: 'baseUrl', label: 'Base URL', muted: true },
          { key: 'authMode', label: 'Auth' },
          { key: 'status', label: 'Setup', status: true },
          { key: 'enabled', label: 'Enabled', render: (row) => (row.enabled ? 'Yes' : 'No') },
          {
            key: 'secrets',
            label: 'Credentials stored',
            render: (row) => [row.hasApiKey && 'API key', row.hasApiSecret && 'Secret', row.hasWebhookSecret && 'Webhook'].filter(Boolean).join(', ') || 'None',
          },
        ]}
        actions={providerActions}
        create={{
          label: 'Add provider',
          confirm: true,
          initial: { authMode: 'api_key', enabled: false },
          fields: [
            { name: 'code', label: 'Provider code', placeholder: 'e.g. BOOKING_COM', minLength: 2 },
            { name: 'name', label: 'Provider name', minLength: 2 },
            { name: 'baseUrl', label: 'API base URL', type: 'url', required: false, placeholder: 'https://…' },
            { name: 'authMode', label: 'Authentication', type: 'select', options: AUTH_MODES },
            { name: 'apiKey', label: 'API key', type: 'password', required: false },
            { name: 'apiSecret', label: 'API secret', type: 'password', required: false },
            { name: 'webhookSecret', label: 'Webhook secret', type: 'password', required: false },
            { name: 'enabled', label: 'Enable provider now', type: 'checkbox', required: false },
          ],
          submit: (payload) => adminService.createOTAProvider(payload),
        }}
        edit={{
          label: 'Update provider',
          confirm: true,
          fields: [
            { name: 'name', label: 'Provider name', minLength: 2 },
            { name: 'baseUrl', label: 'API base URL', type: 'url', required: false },
            { name: 'apiKey', label: 'Replace API key (leave blank to keep)', type: 'password', required: false },
            { name: 'apiSecret', label: 'Replace API secret (leave blank to keep)', type: 'password', required: false },
            { name: 'webhookSecret', label: 'Replace webhook secret (leave blank to keep)', type: 'password', required: false },
          ],
          submit: (id, payload) => adminService.updateOTAProvider(id, payload),
        }}
      />
      <AdminResourcePage
        title="Partner connection requests"
        subtitle="Review requests from partners to connect a property to a provider. Approval records the agreement; inventory, rate and booking sync run only once a provider integration is implemented and verified."
        fetcher={adminService.listOTAConnections}
        searchable={false}
        columns={[
          { key: 'vendorId.businessName', label: 'Partner' },
          { key: 'hotelId.hotelName', label: 'Property' },
          { key: 'providerId.name', label: 'Provider' },
          { key: 'status', label: 'Status', status: true },
          { key: 'mappingStatus', label: 'Mapping', status: true },
          { key: 'syncStatus', label: 'Sync', status: true },
          { key: 'lastError', label: 'Last error', muted: true },
          { key: 'createdAt', label: 'Requested', date: true },
        ]}
        actions={connectionActions}
      />
    </div>
  );
}