import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Eye, EyeOff, ImagePlus, Mail, Save, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { adminService } from '../../../services/adminService.js';
import { extractError } from '../../../utils/format.js';
import { getRows } from '../utils/adminUtils.js';
import AdminImageUpload from '../components/AdminImageUpload.jsx';
import { HOMEPAGE_SECTIONS } from '../../../customer/utils/homepageSections.js';
import { DEFAULT_HERO_INTERVAL } from '../../../customer/utils/heroImages.js';
import { PageLoader } from '../../../components/ui/LoadingState.jsx';

const DEFAULT_FEATURES = [
  { key: 'feature-discovery', title: 'Easy Hotel Discovery', body: 'Search destinations, dates and property types in one focused flow.', icon: 'discovery', visible: true },
  { key: 'feature-partners', title: 'Trusted Hotel Partners', body: 'Explore stays managed through the HotelUpWala hotel partner network.', icon: 'partners', visible: true },
  { key: 'feature-booking', title: 'Simple Booking Experience', body: 'Move from hotel details and room selection through checkout with clear steps.', icon: 'booking', visible: true },
  { key: 'feature-destinations', title: 'Destinations Across India', body: 'Discover stays in cities and destinations published through live platform data.', icon: 'destinations', visible: true },
];

const ABOUT_BLOCKS = [
  { key: 'story', label: 'Our Story' },
  { key: 'mission', label: 'Our Mission' },
  { key: 'vision', label: 'Our Vision' },
  { key: 'why', label: 'Why Choose HotelUpWala?' },
];

async function findPage(slug) {
  const response = await adminService.cmsPages.list({ q: slug, limit: 100 });
  return getRows(response).find((page) => page.slug === slug) || null;
}

function normalizeAboutSections(sections = []) {
  const existing = new Map(sections.map((section) => [section.key, section]));
  const blocks = ABOUT_BLOCKS.map(({ key, label }) => ({
    key,
    title: existing.get(key)?.title || label,
    body: existing.get(key)?.body || '',
    visible: existing.get(key)?.visible !== false,
  }));
  const features = sections.filter((section) => section.key?.startsWith('feature-')).map((feature) => ({
    key: feature.key,
    title: feature.title || '',
    body: feature.body || '',
    icon: feature.icon || feature.key.replace('feature-', ''),
    visible: feature.visible !== false,
  }));
  return [...blocks, ...(features.length ? features : DEFAULT_FEATURES)];
}

export function HomepageManagementPage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingLayout, setSavingLayout] = useState(false);
  const [savingAbout, setSavingAbout] = useState(false);
  const [homePage, setHomePage] = useState(null);
  const [aboutPage, setAboutPage] = useState(null);
  const [sections, setSections] = useState(HOMEPAGE_SECTIONS.map((section) => ({ ...section, visible: true })));
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [heroIntervalMs, setHeroIntervalMs] = useState(DEFAULT_HERO_INTERVAL);
  const [aboutTitle, setAboutTitle] = useState('About HotelUpWala');
  const [aboutContent, setAboutContent] = useState('');
  const [aboutPublished, setAboutPublished] = useState(false);
  const [aboutSections, setAboutSections] = useState(normalizeAboutSections());

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [home, about] = await Promise.all([findPage('home'), findPage('about')]);
      setHomePage(home);
      setSections(HOMEPAGE_SECTIONS.map((section) => {
        const saved = home?.sections?.find((item) => item.key === section.key);
        return { ...section, order: saved?.order ?? section.order, visible: saved?.visible !== false };
      }).sort((a, b) => a.order - b.order || a.key.localeCompare(b.key)));
      setHeroTitle(home?.heroTitle || '');
      setHeroSubtitle(home?.heroSubtitle || '');
      setHeroIntervalMs(home?.heroIntervalMs || DEFAULT_HERO_INTERVAL);
      setAboutPage(about);
      setAboutTitle(about?.title || 'About HotelUpWala');
      setAboutContent(about?.content || '');
      setAboutPublished(Boolean(about?.published));
      setAboutSections(normalizeAboutSections(about?.sections || []));
    } catch (error) {
      setLoadError(extractError(error, 'Could not load homepage content.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function moveSection(index, offset) {
    setSections((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((section, order) => ({ ...section, order: order * 10 }));
    });
  }

  async function saveLayout(event) {
    event.preventDefault();
    setSavingLayout(true);
    const payload = {
      slug: 'home',
      title: homePage?.title || 'Home',
      published: true,
      heroTitle: heroTitle.trim(),
      heroSubtitle: heroSubtitle.trim(),
      heroIntervalMs: Number(heroIntervalMs),
      sections: sections.map((section, order) => ({
        key: section.key,
        title: section.label,
        order: order * 10,
        visible: section.visible,
      })),
    };
    try {
      const result = homePage
        ? await adminService.cmsPages.update(homePage._id || homePage.id, payload)
        : await adminService.cmsPages.create(payload);
      setHomePage(result);
      toast.success('Homepage layout published.');
    } catch (error) {
      toast.error(extractError(error, 'Could not publish homepage layout.'));
    } finally {
      setSavingLayout(false);
    }
  }

  function updateAboutSection(index, field, value) {
    setAboutSections((current) => current.map((section, itemIndex) => (
      itemIndex === index ? { ...section, [field]: value } : section
    )));
  }

  function addFeature() {
    setAboutSections((current) => [
      ...current,
      { key: `feature-custom-${Date.now()}`, title: '', body: '', icon: 'sparkles', visible: true },
    ]);
  }

  function removeFeature(index) {
    setAboutSections((current) => current.filter((section, itemIndex) => itemIndex !== index));
  }

  async function saveAbout(event) {
    event.preventDefault();
    setSavingAbout(true);
    const payload = {
      slug: 'about',
      title: aboutTitle,
      content: aboutContent,
      published: aboutPublished,
      sections: aboutSections.map((section, order) => ({
        key: section.key,
        title: section.title,
        body: section.body,
        icon: section.icon,
        visible: section.visible,
        order,
      })),
    };
    try {
      const result = aboutPage
        ? await adminService.cmsPages.update(aboutPage._id || aboutPage.id, payload)
        : await adminService.cmsPages.create(payload);
      setAboutPage(result);
      toast.success(aboutPublished ? 'About content published.' : 'About content saved as a draft.');
    } catch (error) {
      toast.error(extractError(error, 'Could not save About content.'));
    } finally {
      setSavingAbout(false);
    }
  }

  if (loading) return <PageLoader message="Loading homepage management..." />;
  if (loadError) return <section className="admin-page"><div className="admin-error"><div><strong>Homepage content is unavailable</strong><p>{loadError}</p><button className="admin-text-button" onClick={load}>Try again</button></div></div></section>;

  const aboutImage = aboutPage?.image;
  return (
    <div className="admin-page homepage-management">
      <div className="admin-page-heading">
        <div><span className="admin-eyebrow">CUSTOMER WEBSITE</span><h1>Homepage management</h1><p>Manage what customers see using existing platform content and approved hotel data.</p></div>
        <Link className="admin-button secondary" to="/" target="_blank" rel="noreferrer"><ExternalLink size={14} /> Preview homepage</Link>
      </div>

      <section className="admin-panel homepage-editor-panel">
        <div className="homepage-panel-heading">
          <div><span className="admin-eyebrow">PUBLISHING</span><h2>Section visibility & order</h2><p>Changes are published to the public homepage configuration.</p></div>
        </div>
        <form onSubmit={saveLayout}>
          <div className="homepage-section-list">
            {sections.map((section, index) => (
              <div className="homepage-section-row" key={section.key}>
                <div className="homepage-section-order"><button type="button" className="admin-icon-button" aria-label={`Move ${section.label} up`} disabled={index === 0} onClick={() => moveSection(index, -1)}><ArrowUp size={15} /></button><button type="button" className="admin-icon-button" aria-label={`Move ${section.label} down`} disabled={index === sections.length - 1} onClick={() => moveSection(index, 1)}><ArrowDown size={15} /></button></div>
                <strong>{section.label}</strong>
                <label className="homepage-visibility-toggle"><input type="checkbox" checked={section.visible} onChange={(event) => setSections((current) => current.map((item) => item.key === section.key ? { ...item, visible: event.target.checked } : item))} />{section.visible ? <><Eye size={14} /> Visible</> : <><EyeOff size={14} /> Hidden</>}</label>
              </div>
            ))}
          </div>
          <div className="homepage-hero-copy-fields" style={{ display: 'grid', gap: 12, marginTop: 14 }}>
            <label className="admin-field">Default hero heading (use a new line before &ldquo;Only at HotelUpWala&rdquo; for golden accent)
              <input maxLength={150} value={heroTitle} onChange={(event) => setHeroTitle(event.target.value)} placeholder="Stay Smart. Stay Comfortable.&#10;Only at HotelUpWala" />
            </label>
            <label className="admin-field">Default hero subtitle
              <input maxLength={300} value={heroSubtitle} onChange={(event) => setHeroSubtitle(event.target.value)} placeholder="Discover the best hotels across India with premium service and great prices." />
            </label>
          </div>
          <label className="admin-field homepage-interval-field">Hero slide interval (milliseconds)<input type="number" min="2500" max="15000" step="500" required value={heroIntervalMs} onChange={(event) => setHeroIntervalMs(Number(event.target.value))} /><small>Between 2.5 and 15 seconds. The customer page respects reduced-motion preferences.</small></label>
          <div className="admin-modal-actions"><button className="admin-button primary" type="submit" disabled={savingLayout}><Save size={14} />{savingLayout ? 'Publishing…' : 'Save & publish layout'}</button></div>
        </form>
      </section>

      <section className="homepage-content-links">
        <Link to="/admin/catalogue?resource=banners"><ImagePlus size={19} /><span><strong>Hero slides &amp; promotions</strong><small>Upload imagery, edit copy, dates, links, activation and order.</small></span></Link>
        <Link to="/admin/catalogue?resource=cities"><ImagePlus size={19} /><span><strong>Popular destinations</strong><small>Manage destination name, description, image, mapping and order.</small></span></Link>
        <Link to="/admin/catalogue?resource=propertyTypes"><ImagePlus size={19} /><span><strong>Property categories</strong><small>Manage active categories using existing property type values.</small></span></Link>
        <Link to="/admin/hotels"><Eye size={19} /><span><strong>Featured &amp; popular hotels</strong><small>Approve properties, control public visibility and choose featured stays.</small></span></Link>
        <Link to="/admin/coupons"><Save size={19} /><span><strong>Offers &amp; coupon rules</strong><small>Manage real public coupons and their validity periods.</small></span></Link>
        <Link to="/admin/inbox?tab=newsletter"><Mail size={19} /><span><strong>Newsletter subscribers</strong><small>View, search and manage subscribed customer emails.</small></span></Link>
      </section>

      <section className="admin-panel homepage-editor-panel">
        <div className="homepage-panel-heading">
          <div><span className="admin-eyebrow">ABOUT HOTELUPWALA</span><h2>About page content</h2><p>Publish the platform introduction, story, mission, vision and feature cards.</p></div>
        </div>
        <form className="admin-form homepage-about-form" onSubmit={saveAbout}>
          <label>Heading<input required maxLength={150} value={aboutTitle} onChange={(event) => setAboutTitle(event.target.value)} /></label>
          <label>Introduction<textarea rows={4} maxLength={100000} value={aboutContent} onChange={(event) => setAboutContent(event.target.value)} placeholder="Write the platform introduction." /></label>
          {aboutPage ? (
            <AdminImageUpload
              image={aboutImage}
              alt="About page image"
              onUpload={(file, progress) => adminService.cmsPages.uploadImage(aboutPage._id || aboutPage.id, file, progress)}
              onRemove={() => adminService.cmsPages.removeImage(aboutPage._id || aboutPage.id)}
              onChanged={load}
            />
          ) : <p className="admin-field-help">Save the About page once before uploading its image.</p>}
          <div className="homepage-about-sections">
            {aboutSections.map((section, index) => (
              <fieldset className="homepage-about-section" key={section.key}>
                <legend>{ABOUT_BLOCKS.find((block) => block.key === section.key)?.label || 'Feature card'}</legend>
                <label>Title<input maxLength={150} value={section.title} onChange={(event) => updateAboutSection(index, 'title', event.target.value)} /></label>
                <label>Copy<textarea rows={3} maxLength={20000} value={section.body} onChange={(event) => updateAboutSection(index, 'body', event.target.value)} /></label>
                {section.key.startsWith('feature-') && (
                  <div className="homepage-feature-controls">
                    <label>Icon<select value={section.icon} onChange={(event) => updateAboutSection(index, 'icon', event.target.value)}><option value="discovery">Hotel discovery</option><option value="partners">Partners</option><option value="booking">Booking</option><option value="destinations">Destinations</option><option value="sparkles">Sparkles</option></select></label>
                    <label className="homepage-visibility-toggle"><input type="checkbox" checked={section.visible} onChange={(event) => updateAboutSection(index, 'visible', event.target.checked)} />Show card</label>
                    {!DEFAULT_FEATURES.some((feature) => feature.key === section.key) && <button type="button" className="admin-row-action danger" onClick={() => removeFeature(index)}><Trash2 size={12} /> Remove</button>}
                  </div>
                )}
              </fieldset>
            ))}
          </div>
          <div className="homepage-about-footer">
            <button type="button" className="admin-button secondary" onClick={addFeature}>Add feature card</button>
            <label className="homepage-visibility-toggle"><input type="checkbox" checked={aboutPublished} onChange={(event) => setAboutPublished(event.target.checked)} />Publish About page</label>
          </div>
          <div className="admin-modal-actions"><button className="admin-button primary" type="submit" disabled={savingAbout}><Save size={14} />{savingAbout ? 'Saving…' : aboutPublished ? 'Save & publish About page' : 'Save About draft'}</button></div>
        </form>
      </section>
    </div>
  );
}
