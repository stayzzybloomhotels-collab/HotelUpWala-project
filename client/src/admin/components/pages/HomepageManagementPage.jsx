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
  if (loadError) return <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5"><div className="flex items-start gap-3 m-4 py-3.5 px-4 border border-admin-danger-border rounded-lg text-admin-danger bg-admin-danger-bg-soft [&_strong]:text-admin-text-danger [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-1.5 [&_p]:text-admin-text-danger-muted"><div><strong>Homepage content is unavailable</strong><p>{loadError}</p><button className="p-0 border-0 text-admin-ink bg-transparent text-[13px] font-semibold cursor-pointer underline underline-offset-[2px]" onClick={load}>Try again</button></div></div></section>;

  const aboutImage = aboutPage?.image;
  return (
    <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5 gap-4 [&_[data-tw-admin-modal-actions]]:mt-4">
      <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5">
        <div><span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >CUSTOMER WEBSITE</span><h1>Homepage management</h1><p>Manage what customers see using existing platform content and approved hotel data.</p></div>
        <Link className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" to="/" target="_blank" rel="noreferrer" data-tw-admin-button="" ><ExternalLink size={14} /> Preview homepage</Link>
      </div>

      <section className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] p-5 max-[640px]:p-3.5">
        <div className="flex items-start justify-between gap-3.5 mb-3.5 [&_h2]:mt-0 [&_h2]:mx-0 [&_h2]:mb-1.5 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650] [&_p]:m-0 [&_p]:text-admin-muted [&_p]:text-[13px]">
          <div><span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >PUBLISHING</span><h2>Section visibility & order</h2><p>Changes are published to the public homepage configuration.</p></div>
        </div>
        <form onSubmit={saveLayout}>
          <div className="flex flex-col overflow-hidden border border-admin-border rounded-lg">
            {sections.map((section, index) => (
              <div className="min-h-12 grid grid-cols-[70px_minmax(0,_1fr)_130px] items-center gap-2.5 py-1.5 px-3 border-b border-admin-border-muted [&:last-child]:border-b-0 [&>strong]:text-admin-ink [&>strong]:text-[13px] [&>strong]:font-medium max-[640px]:grid-cols-[62px_minmax(0,_1fr)_96px] max-[640px]:gap-1.5 max-[640px]:py-1.5 max-[640px]:px-2" key={section.key}>
                <div className="flex items-center [&_[data-tw-admin-icon-button]]:w-7 [&_[data-tw-admin-icon-button]]:h-7 [&_[data-tw-admin-icon-button]:disabled]:opacity-[.35] [&_[data-tw-admin-icon-button]:disabled]:cursor-not-allowed"><button type="button" className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed" aria-label={`Move ${section.label} up`} disabled={index === 0} onClick={() => moveSection(index, -1)} data-tw-admin-icon-button="" ><ArrowUp size={15} /></button><button type="button" className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed" aria-label={`Move ${section.label} down`} disabled={index === sections.length - 1} onClick={() => moveSection(index, 1)} data-tw-admin-icon-button="" ><ArrowDown size={15} /></button></div>
                <strong>{section.label}</strong>
                <label className="inline-flex items-center gap-[7px] text-admin-text text-[13px] whitespace-nowrap [&_input]:w-[15px] [&_input]:h-[15px] [&_input]:m-0 [&_input]:accent-admin-ink" data-tw-homepage-visibility-toggle="" ><input type="checkbox" checked={section.visible} onChange={(event) => setSections((current) => current.map((item) => item.key === section.key ? { ...item, visible: event.target.checked } : item))} />{section.visible ? <><Eye size={14} /> Visible</> : <><EyeOff size={14} /> Hidden</>}</label>
              </div>
            ))}
          </div>
          <div className="grid gap-3 mt-3">
            <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal">Default hero heading (use a new line before &ldquo;Only at HotelUpWala&rdquo; for golden accent)
              <input maxLength={150} value={heroTitle} onChange={(event) => setHeroTitle(event.target.value)} placeholder="Stay Smart. Stay Comfortable.&#10;Only at HotelUpWala" />
            </label>
            <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal">Default hero subtitle
              <input maxLength={300} value={heroSubtitle} onChange={(event) => setHeroSubtitle(event.target.value)} placeholder="Discover the best hotels across India with premium service and great prices." />
            </label>
          </div>
          <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal w-[min(340px,_100%)] flex flex-col gap-1.5 mt-4 text-admin-text text-[13px] font-medium [&_input]:h-9 [&_input]:py-0 [&_input]:px-2.5 [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:text-admin-ink [&_input]:text-[13px] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal">Hero slide interval (milliseconds)<input type="number" min="2500" max="15000" step="500" required value={heroIntervalMs} onChange={(event) => setHeroIntervalMs(Number(event.target.value))} /><small>Between 2.5 and 15 seconds. The customer page respects reduced-motion preferences.</small></label>
          <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" ><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" type="submit" disabled={savingLayout} data-tw-admin-button="" ><Save size={14} />{savingLayout ? 'Publishing…' : 'Save & publish layout'}</button></div>
        </form>
      </section>

      <section className="grid grid-cols-2 gap-2.5 [&>a]:min-w-0 [&>a]:min-h-[68px] [&>a]:flex [&>a]:items-center [&>a]:gap-3 [&>a]:py-[13px] [&>a]:px-[15px] [&>a]:border [&>a]:border-admin-border [&>a]:rounded-lg [&>a]:text-admin-accent [&>a]:bg-admin-white [&>a]:transition-colors [&>a]:duration-150 [&>a:hover]:border-admin-border-strong [&>a:hover]:bg-admin-surface-soft [&>a>span]:min-w-0 [&>a>span]:flex [&>a>span]:flex-col [&>a>span]:gap-1 [&_strong]:text-admin-ink [&_strong]:text-[13px] [&_strong]:font-semibold [&_small]:text-admin-muted [&_small]:text-[12.5px] [&_small]:leading-[1.45] max-[640px]:grid-cols-1">
        <Link to="/admin/catalogue?resource=banners"><ImagePlus size={19} /><span><strong>Hero slides &amp; promotions</strong><small>Upload imagery, edit copy, dates, links, activation and order.</small></span></Link>
        <Link to="/admin/catalogue?resource=cities"><ImagePlus size={19} /><span><strong>Popular destinations</strong><small>Manage destination name, description, image, mapping and order.</small></span></Link>
        <Link to="/admin/catalogue?resource=propertyTypes"><ImagePlus size={19} /><span><strong>Property categories</strong><small>Manage active categories using existing property type values.</small></span></Link>
        <Link to="/admin/hotels"><Eye size={19} /><span><strong>Featured &amp; popular hotels</strong><small>Approve properties, control public visibility and choose featured stays.</small></span></Link>
        <Link to="/admin/coupons"><Save size={19} /><span><strong>Offers &amp; coupon rules</strong><small>Manage real public coupons and their validity periods.</small></span></Link>
        <Link to="/admin/inbox?tab=newsletter"><Mail size={19} /><span><strong>Newsletter subscribers</strong><small>View, search and manage subscribed customer emails.</small></span></Link>
      </section>

      <section className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] p-5 max-[640px]:p-3.5">
        <div className="flex items-start justify-between gap-3.5 mb-3.5 [&_h2]:mt-0 [&_h2]:mx-0 [&_h2]:mb-1.5 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650] [&_p]:m-0 [&_p]:text-admin-muted [&_p]:text-[13px]">
          <div><span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >ABOUT HOTELUPWALA</span><h2>About page content</h2><p>Publish the platform introduction, story, mission, vision and feature cards.</p></div>
        </div>
        <form className="flex flex-col gap-3.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1.5 [&_label]:text-admin-text [&_label]:text-[13px] [&_label]:font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_textarea]:w-full [&_textarea]:min-h-[38px] [&_textarea]:py-2 [&_textarea]:px-[11px] [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-md [&_textarea]:outline-none [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_textarea]:resize-y [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea:focus]:border-admin-ink [&_textarea:focus]:shadow-[0_0_0_3px_#142a431f] [&_input[type=checkbox]]:w-4 [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:min-h-4 [&_input[type=checkbox]]:flex-[0_0_16px] [&_input[type=checkbox]]:m-0 [&_input[type=checkbox]]:p-0 [&_input[type=checkbox]]:accent-admin-ink [&_[data-tw-admin-image-input]]:hidden [&_[data-tw-homepage-visibility-toggle]]:inline-flex [&_[data-tw-homepage-visibility-toggle]]:flex-row [&_[data-tw-homepage-visibility-toggle]]:items-center [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:min-h-[15px] [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:p-0 [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:border-0 gap-3.5 [&>label]:flex [&>label]:flex-col [&>label]:gap-1.5 [&>label]:text-admin-text [&>label]:text-[13px] [&>label]:font-medium [&_input:not([type=checkbox])]:w-full [&_input:not([type=checkbox])]:py-[9px] [&_input:not([type=checkbox])]:px-[11px] [&_input:not([type=checkbox])]:border [&_input:not([type=checkbox])]:border-admin-border [&_input:not([type=checkbox])]:rounded-md [&_input:not([type=checkbox])]:outline-none [&_input:not([type=checkbox])]:text-admin-ink [&_input:not([type=checkbox])]:bg-admin-white [&_input:not([type=checkbox])]:text-[13px] [&_textarea]:w-full [&_textarea]:py-[9px] [&_textarea]:px-[11px] [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-md [&_textarea]:outline-none [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_select]:w-full [&_select]:py-[9px] [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea:focus]:border-admin-ink [&_textarea:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea]:resize-y [&_textarea]:leading-[1.55] [&_[data-tw-admin-image-control]]:w-fit-content [&_[data-tw-admin-image-control]]:flex-wrap" onSubmit={saveAbout}>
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
          ) : <p className="text-admin-muted text-xs font-normal leading-normal" data-tw-admin-field-help="" >Save the About page once before uploading its image.</p>}
          <div className="grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
            {aboutSections.map((section, index) => (
              <fieldset className="min-w-0 flex flex-col gap-2.5 p-3.5 border border-admin-border rounded-lg [&_legend]:py-0 [&_legend]:px-1.5 [&_legend]:text-admin-ink [&_legend]:text-[13px] [&_legend]:font-semibold [&>label]:min-w-0 [&>label]:flex [&>label]:flex-col [&>label]:gap-[5px] [&>label]:text-admin-muted [&>label]:text-[12.5px] [&_input:not([type=checkbox])]:w-full [&_input:not([type=checkbox])]:min-w-0 [&_input:not([type=checkbox])]:py-2 [&_input:not([type=checkbox])]:px-2.5 [&_input:not([type=checkbox])]:border [&_input:not([type=checkbox])]:border-admin-border [&_input:not([type=checkbox])]:rounded-[5px] [&_input:not([type=checkbox])]:text-admin-ink [&_input:not([type=checkbox])]:bg-admin-white [&_input:not([type=checkbox])]:text-[13px] [&_textarea]:w-full [&_textarea]:min-w-0 [&_textarea]:py-2 [&_textarea]:px-2.5 [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-[5px] [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_select]:w-full [&_select]:min-w-0 [&_select]:py-2 [&_select]:px-2.5 [&_select]:border [&_select]:border-admin-border [&_select]:rounded-[5px] [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px]" key={section.key}>
                <legend>{ABOUT_BLOCKS.find((block) => block.key === section.key)?.label || 'Feature card'}</legend>
                <label>Title<input maxLength={150} value={section.title} onChange={(event) => updateAboutSection(index, 'title', event.target.value)} /></label>
                <label>Copy<textarea rows={3} maxLength={20000} value={section.body} onChange={(event) => updateAboutSection(index, 'body', event.target.value)} /></label>
                {section.key.startsWith('feature-') && (
                  <div className="[&>label]:min-w-0 [&>label]:flex [&>label]:flex-col [&>label]:gap-[5px] [&>label]:text-admin-muted [&>label]:text-[12.5px] flex items-end gap-3 flex-wrap [&>label:first-child]:w-[min(190px,_100%)] [&_[data-tw-homepage-visibility-toggle]]:min-h-8">
                    <label>Icon<select value={section.icon} onChange={(event) => updateAboutSection(index, 'icon', event.target.value)}><option value="discovery">Hotel discovery</option><option value="partners">Partners</option><option value="booking">Booking</option><option value="destinations">Destinations</option><option value="sparkles">Sparkles</option></select></label>
                    <label className="inline-flex items-center gap-[7px] text-admin-text text-[13px] whitespace-nowrap [&_input]:w-[15px] [&_input]:h-[15px] [&_input]:m-0 [&_input]:accent-admin-ink" data-tw-homepage-visibility-toggle="" ><input type="checkbox" checked={section.visible} onChange={(event) => updateAboutSection(index, 'visible', event.target.checked)} />Show card</label>
                    {!DEFAULT_FEATURES.some((feature) => feature.key === section.key) && <button type="button" className="min-h-7 py-0 px-[9px] border border-admin-border rounded-[5px] text-admin-text bg-admin-white text-xs font-medium cursor-pointer hover:border-admin-border-strong hover:bg-admin-surface [&.danger]:text-admin-danger danger" onClick={() => removeFeature(index)}><Trash2 size={12} /> Remove</button>}
                  </div>
                )}
              </fieldset>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 flex-wrap [&>[data-tw-homepage-visibility-toggle]]:py-2 [&>[data-tw-homepage-visibility-toggle]]:px-2.5 [&>[data-tw-homepage-visibility-toggle]]:border [&>[data-tw-homepage-visibility-toggle]]:border-admin-border [&>[data-tw-homepage-visibility-toggle]]:rounded-md">
            <button type="button" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={addFeature} data-tw-admin-button="" >Add feature card</button>
            <label className="inline-flex items-center gap-[7px] text-admin-text text-[13px] whitespace-nowrap [&_input]:w-[15px] [&_input]:h-[15px] [&_input]:m-0 [&_input]:accent-admin-ink" data-tw-homepage-visibility-toggle="" ><input type="checkbox" checked={aboutPublished} onChange={(event) => setAboutPublished(event.target.checked)} />Publish About page</label>
          </div>
          <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" ><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" type="submit" disabled={savingAbout} data-tw-admin-button="" ><Save size={14} />{savingAbout ? 'Saving…' : aboutPublished ? 'Save & publish About page' : 'Save About draft'}</button></div>
        </form>
      </section>
    </div>
  );
}
