import { useSearchParams } from 'react-router-dom';
import AdminResourcePage from '../components/resources/AdminResourcePage.jsx';
import { adminService } from '../../../services/adminService.js';
import { PROPERTY_TYPES } from '../../../utils/constants.js';

const imagePreview = (row) => row.image?.url
  ? <img className="admin-image-thumbnail" src={row.image.url} alt="" loading="lazy" />
  : <span className="admin-muted">No image</span>;

const propertyTypeService = {
  list: (params) => adminService.categories.list({ ...params, matchField: 'propertyType' }),
  get: adminService.categories.get,
  create: (payload) => {
    const { ['match.value']: value, ...rest } = payload;
    return adminService.categories.create({ ...rest, match: { field: 'propertyType', value } });
  },
  update: (id, payload) => {
    const { ['match.value']: value, ...rest } = payload;
    return adminService.categories.update(id, {
      ...rest,
      ...(value ? { match: { field: 'propertyType', value } } : {}),
    });
  },
  remove: adminService.categories.remove,
  uploadImage: adminService.categories.uploadImage,
  removeImage: adminService.categories.removeImage,
};

export function CataloguePage() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('resource') || 'categories';
  const resources = {
    categories: {
      title: 'Categories',
      service: adminService.categories,
      columns: [
        { key: 'name', label: 'Name' }, { key: 'slug', label: 'Slug' },
        { key: 'description', label: 'Description' }, { key: 'active', label: 'Active' },
      ],
    },
    propertyTypes: {
      title: 'Property types',
      service: propertyTypeService,
      columns: [
        { key: 'match.value', label: 'Property type' }, { key: 'name', label: 'Display name' },
        { key: 'image', label: 'Image', render: imagePreview },
        { key: 'description', label: 'Description' }, { key: 'order', label: 'Order' },
        { key: 'active', label: 'Active' },
      ],
    },
    amenities: {
      title: 'Amenities',
      service: adminService.amenities,
      columns: [{ key: 'name', label: 'Name' }, { key: 'icon', label: 'Icon' }, { key: 'group', label: 'Group' }, { key: 'active', label: 'Active' }],
    },
    cities: {
      title: 'Cities',
      service: adminService.cities,
      columns: [
        { key: 'name', label: 'City' }, { key: 'state', label: 'State' }, { key: 'key', label: 'Search mapping' },
        { key: 'image', label: 'Image', render: imagePreview },
        { key: 'description', label: 'Description' }, { key: 'popular', label: 'Popular' },
        { key: 'order', label: 'Order' }, { key: 'active', label: 'Active' },
      ],
    },
    banners: {
      title: 'Banners & promotions',
      service: adminService.banners,
      columns: [
        { key: 'title', label: 'Title' }, { key: 'image', label: 'Image', render: imagePreview }, { key: 'placement', label: 'Placement' },
        { key: 'buttonText', label: 'Button' }, { key: 'startsAt', label: 'Starts', date: true },
        { key: 'endsAt', label: 'Ends', date: true }, { key: 'order', label: 'Order' },
        { key: 'active', label: 'Active' },
      ],
    },
    faqs: {
      title: 'FAQs',
      service: adminService.faqs,
      columns: [{ key: 'question', label: 'Question' }, { key: 'category', label: 'Category' }, { key: 'order', label: 'Order' }, { key: 'active', label: 'Active' }],
    },
    pages: {
      title: 'CMS pages',
      service: adminService.cmsPages,
      columns: [
        { key: 'title', label: 'Title' }, { key: 'slug', label: 'Slug' },
        { key: 'updatedAt', label: 'Updated', date: true }, { key: 'published', label: 'Published' },
      ],
    },
  };
  const resource = resources[selected] || resources.categories;
  const fields = {
    categories: [
      { name: 'name', label: 'Name' }, { name: 'description', label: 'Description', type: 'textarea', required: false },
      { name: 'icon', label: 'Icon name', required: false }, { name: 'order', label: 'Display order', type: 'number', required: false },
      { name: 'active', label: 'Active', type: 'checkbox' },
    ],
    propertyTypes: [
      { name: 'name', label: 'Display name' },
      { name: 'match.value', label: 'Existing property type', type: 'select', options: PROPERTY_TYPES.map((value) => ({ value, label: value })) },
      { name: 'description', label: 'Description', type: 'textarea', required: false },
      { name: 'order', label: 'Display order', type: 'number', required: false },
      { name: 'active', label: 'Active', type: 'checkbox' },
    ],
    amenities: [
      { name: 'name', label: 'Amenity name' }, { name: 'icon', label: 'Icon name', required: false },
      { name: 'group', label: 'Applies to', type: 'select', required: false, options: [{ value: 'hotel', label: 'Hotel' }, { value: 'room', label: 'Room' }, { value: 'both', label: 'Both' }] },
    ],
    cities: [
      { name: 'name', label: 'City name' }, { name: 'state', label: 'State', required: false },
      { name: 'description', label: 'Short description', type: 'textarea', required: false },
      { name: 'popular', label: 'Show on homepage', type: 'checkbox' },
      { name: 'order', label: 'Display order', type: 'number', required: false },
      { name: 'active', label: 'Active', type: 'checkbox' },
    ],
    banners: [
      { name: 'title', label: 'Heading' }, { name: 'subtitle', label: 'Subtitle', type: 'textarea', required: false },
      { name: 'buttonText', label: 'Button text', required: false }, { name: 'linkUrl', label: 'Button destination', required: false },
      { name: 'placement', label: 'Placement', type: 'select', options: [{ value: 'hero', label: 'Hero slider' }, { value: 'offer', label: 'Offer' }, { value: 'promo', label: 'Promotion' }, { value: 'footer', label: 'Footer' }] },
      { name: 'couponCode', label: 'Existing coupon code', required: false },
      { name: 'startsAt', label: 'Starts on', type: 'date', required: false },
      { name: 'endsAt', label: 'Ends on', type: 'date', required: false },
      { name: 'order', label: 'Display order', type: 'number', required: false },
      { name: 'active', label: 'Active / published', type: 'checkbox' },
    ],
    faqs: [
      { name: 'question', label: 'Question' }, { name: 'answer', label: 'Answer', type: 'textarea' },
      { name: 'category', label: 'Category', required: false },
      { name: 'order', label: 'Display order', type: 'number', required: false },
      { name: 'active', label: 'Active', type: 'checkbox' },
    ],
    pages: [
      { name: 'title', label: 'Page title' }, { name: 'slug', label: 'Slug', required: false },
      { name: 'content', label: 'Introduction / page content', type: 'textarea', required: false },
      { name: 'heroIntervalMs', label: 'Hero interval (milliseconds)', type: 'number', min: 2500, max: 15000, required: false },
      { name: 'published', label: 'Published', type: 'checkbox' },
    ],
  }[selected] || [{ name: 'name', label: 'Name' }, { name: 'description', label: 'Description', type: 'textarea', required: false }];

  const create = {
    label: `Add ${resource.title.toLowerCase().replace(/s$/, '')}`,
    submit: (payload) => resource.service.create(payload),
    fields,
    initial: { active: true, popular: false, order: 0 },
  };
  const edit = {
    label: `Edit ${resource.title.toLowerCase().replace(/s$/, '')}`,
    submit: (id, payload) => resource.service.update(id, payload),
    fields: selected === 'pages' ? fields.filter((field) => field.name !== 'slug') : fields,
  };
  const activeKey = selected === 'pages' ? 'published' : 'active';
  const actions = [
    { label: selected === 'pages' ? 'Unpublish' : 'Deactivate', tone: 'danger', confirm: true, disabled: (row) => row[activeKey] === false, run: (row) => resource.service.update(row._id || row.id, { [activeKey]: false }) },
    { label: selected === 'pages' ? 'Publish' : 'Activate', disabled: (row) => row[activeKey] === true, run: (row) => resource.service.update(row._id || row.id, { [activeKey]: true }) },
    { label: 'Delete', tone: 'danger', confirm: true, run: (row) => resource.service.remove(row._id || row.id) },
  ];
  const imageControl = ['categories', 'propertyTypes', 'cities', 'banners', 'pages'].includes(selected)
    ? {
      getImage: (row) => row.image,
      alt: (row) => `${row.title || row.name || 'Page'} image`,
      upload: (row, file, progress) => resource.service.uploadImage(row._id || row.id, file, progress),
      remove: (row) => resource.service.removeImage(row._id || row.id),
    }
    : undefined;

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div><span className="admin-eyebrow">PLATFORM CONTENT</span><h1>Master data & CMS</h1><p>Maintain the catalogue and customer-facing site content.</p></div>
        <select className="admin-select" value={selected} onChange={(event) => setParams({ resource: event.target.value })}>
          {Object.entries(resources).map(([key, value]) => <option key={key} value={key}>{value.title}</option>)}
        </select>
      </div>
      <AdminResourcePage
        key={selected}
        title={resource.title}
        subtitle={`Manage ${resource.title.toLowerCase()} shown across HotelUpWala.`}
        fetcher={resource.service.list}
        columns={resource.columns}
        actions={actions}
        create={create}
        edit={edit}
        imageControl={imageControl}
      />
    </div>
  );
}
