import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp, Bell, Building2, ChevronDown, Facebook, Heart, Instagram, Linkedin,
  LogOut, Mail, MapPin, Menu, Phone, Ticket, UserRound, X, Youtube,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext.jsx';
import { publicApi } from '../../services/publicService.js';
import BrandLogo from '../../components/ui/BrandLogo.jsx';
import NotificationBell from '../../components/ui/NotificationBell.jsx';
import ProfileAvatar from '../../components/ui/ProfileAvatar.jsx';
import { PROPERTY_TYPES, VENDOR_PORTAL_URL } from '../../utils/constants.js';
import { resolveMediaUrl } from '../../utils/format.js';

const DEFAULT_CONTACT = {
  phone: '+91 92171 77397',
  email: 'info@hotelupwala.com',
  address: 'Noida, Uttar Pradesh',
};

export default function CustomerLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [ddOpen, setDdOpen] = useState(false);
  const [hotelsOpen, setHotelsOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [contact, setContact] = useState(DEFAULT_CONTACT);

  const hotelsToggleRef = useRef(null);
  const hotelsNavRef = useRef(null);
  const offersToggleRef = useRef(null);
  const offersNavRef = useRef(null);
  const profileMenuRef = useRef(null);
  const menuToggleRef = useRef(null);

  const auth = useAuth('customer');
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!auth.initialized && !auth.loading) auth.ensureSession();
  }, [auth]);

  useEffect(() => {
    let active = true;
    publicApi.home()
      .then((data) => {
        if (!active || !data?.contact) return;
        setContact({
          phone: data.contact.phone?.trim() || DEFAULT_CONTACT.phone,
          email: data.contact.email?.trim() || DEFAULT_CONTACT.email,
          address: data.contact.address?.trim() || DEFAULT_CONTACT.address,
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setDdOpen(false);
    setHotelsOpen(false);
    setOffersOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setDdOpen(false);
      setOffersOpen(false);
      if (hotelsOpen) {
        setHotelsOpen(false);
        hotelsToggleRef.current?.focus();
      } else if (menuOpen) {
        setMenuOpen(false);
        menuToggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen, hotelsOpen]);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  useEffect(() => {
    const closeOutside = (event) => {
      if (hotelsOpen && !hotelsNavRef.current?.contains(event.target)) setHotelsOpen(false);
      if (offersOpen && !offersNavRef.current?.contains(event.target)) setOffersOpen(false);
      if (ddOpen && !profileMenuRef.current?.contains(event.target)) setDdOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [hotelsOpen, offersOpen, ddOpen]);

  const signOut = async () => {
    setDdOpen(false);
    setMenuOpen(false);
    await auth.logout();
    toast.success('You have signed out.');
    navigate('/', { replace: true });
  };

  const profileImageUrl = resolveMediaUrl(auth.user?.profileImage?.url);
  const firstName = typeof auth.user?.name === 'string'
    ? auth.user.name.trim().split(/\s+/)[0]
    : '';
  const phoneHref = `tel:${contact.phone.replace(/[^\d+]/g, '')}`;
  const emailHref = `mailto:${contact.email}`;
  const isHotelsActive = location.pathname.startsWith('/hotels');
  const isOffersActive = location.pathname === '/offers';

  return (
    <>
      <div className="topbar">
        <div className="wrap topbar-inner">
          <div className="topbar-left">
            <a href={phoneHref} className="topbar-contact-link">
              <Phone size={12} /> <span>{contact.phone}</span>
            </a>
            <span className="topbar-sep" aria-hidden="true">|</span>
            <a href={emailHref} className="topbar-contact-link">
              <Mail size={12} /> <span>{contact.email}</span>
            </a>
          </div>
          <nav className="topbar-right" aria-label="Utility navigation">
            <Link to="/hotels">Our Hotels</Link>
            <span className="topbar-sep" aria-hidden="true">|</span>
            <Link to="/faq">Help</Link>
            <span className="topbar-sep" aria-hidden="true">|</span>
            <Link to="/offers">Offers</Link>
          </nav>
        </div>
      </div>

      <header className="huw-header">
        <div className="wrap nav">
          <BrandLogo variant="header" />

          <div className="mobile-nav-actions" aria-label="Quick account actions">
            {auth.isAuthenticated ? (
              <Link className="mobile-profile-action" to="/profile" onClick={() => setMenuOpen(false)}>
                <ProfileAvatar imageUrl={profileImageUrl} name={firstName} iconSize={16} />
                {firstName && <span className="mobile-profile-name">{firstName}</span>}
              </Link>
            ) : (
              <Link className="mobile-login-action" to="/login" onClick={() => setMenuOpen(false)}>
                Login
              </Link>
            )}
          </div>

          <button
            type="button"
            ref={menuToggleRef}
            className="burger"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="customer-navigation"
            onClick={() => {
              setMenuOpen((open) => !open);
              setHotelsOpen(false);
              setOffersOpen(false);
            }}
          >
            {menuOpen ? <X size={23} /> : <Menu size={23} />}
          </button>

          <nav id="customer-navigation" className={`huw-nav ${menuOpen ? 'open' : ''}`} aria-label="Main navigation">
            <div className="links">
              <NavLink to="/" end onClick={() => setMenuOpen(false)}>Home</NavLink>

              <div className="property-nav" ref={hotelsNavRef}>
                <button
                  type="button"
                  ref={hotelsToggleRef}
                  className={`property-nav-toggle ${isHotelsActive ? 'active' : ''}`}
                  aria-expanded={hotelsOpen}
                  aria-controls="hotels-nav-menu"
                  onClick={() => { setHotelsOpen((open) => !open); setOffersOpen(false); }}
                >
                  Hotels <ChevronDown size={14} />
                </button>
                <div id="hotels-nav-menu" className="property-nav-menu" hidden={!hotelsOpen}>
                  <Link to="/hotels" className="nav-menu-featured" onClick={() => { setHotelsOpen(false); setMenuOpen(false); }}>
                    All Hotels &amp; Stays
                  </Link>
                  {PROPERTY_TYPES.map((propertyType) => (
                    <Link
                      key={propertyType}
                      to={`/hotels?propertyType=${encodeURIComponent(propertyType)}`}
                      onClick={() => { setHotelsOpen(false); setMenuOpen(false); }}
                    >
                      {propertyType}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="property-nav" ref={offersNavRef}>
                <button
                  type="button"
                  ref={offersToggleRef}
                  className={`property-nav-toggle ${isOffersActive ? 'active' : ''}`}
                  aria-expanded={offersOpen}
                  aria-controls="offers-nav-menu"
                  onClick={() => { setOffersOpen((open) => !open); setHotelsOpen(false); }}
                >
                  Offers <ChevronDown size={14} />
                </button>
                <div id="offers-nav-menu" className="property-nav-menu" hidden={!offersOpen}>
                  <Link to="/offers" onClick={() => { setOffersOpen(false); setMenuOpen(false); }}>
                    All Active Offers
                  </Link>
                  <Link to="/hotels?freeCancellation=true" onClick={() => { setOffersOpen(false); setMenuOpen(false); }}>
                    Free Cancellation Stays
                  </Link>
                  <Link to="/hotels?sort=price_asc" onClick={() => { setOffersOpen(false); setMenuOpen(false); }}>
                    Best Value Stays
                  </Link>
                </div>
              </div>

              <NavLink to="/about" onClick={() => setMenuOpen(false)}>About Us</NavLink>
              <NavLink to="/contact" onClick={() => setMenuOpen(false)}>Contact</NavLink>

              {auth.isAuthenticated && (
                <div className="drawer-account-links">
                  <NavLink to="/account" onClick={() => setMenuOpen(false)}>
                    <UserRound size={16} /> My Account
                  </NavLink>
                  <NavLink to="/profile" onClick={() => setMenuOpen(false)}>
                    <UserRound size={16} /> My Profile
                  </NavLink>
                  <NavLink to="/addresses" onClick={() => setMenuOpen(false)}>
                    <MapPin size={16} /> Addresses
                  </NavLink>
                  <NavLink to="/bookings" onClick={() => setMenuOpen(false)}>
                    <Ticket size={16} /> My Bookings
                  </NavLink>
                  <NavLink to="/wishlist" onClick={() => setMenuOpen(false)}>
                    <Heart size={16} /> Wishlist
                  </NavLink>
                  <NavLink to="/notifications" onClick={() => setMenuOpen(false)}>
                    <Bell size={16} /> Notifications
                  </NavLink>
                  <button type="button" className="drawer-signout" onClick={signOut}>
                    <LogOut size={16} /> Logout
                  </button>
                </div>
              )}
            </div>

            <div className="acts">
              <a
                className="huw-btn partner-btn sm"
                href={`${VENDOR_PORTAL_URL}/vendor/register`}
                onClick={() => setMenuOpen(false)}
              >
                <Building2 size={15} />
                <span>Partner With Us</span>
              </a>

              {auth.isAuthenticated ? (
                <>
                  <Link className="header-bookings-link" to="/bookings" onClick={() => setMenuOpen(false)}>
                    <Ticket size={16} />
                    <span>My Bookings</span>
                  </Link>
                  <Link className="header-wishlist-link" to="/wishlist" aria-label="Wishlist" onClick={() => setMenuOpen(false)}>
                    <Heart size={17} />
                  </Link>
                  <NotificationBell audience="customer" viewAllPath="/notifications" />
                  <div className="dd" ref={profileMenuRef}>
                    <button
                      type="button"
                      className="av"
                      onClick={() => setDdOpen((open) => !open)}
                      aria-expanded={ddOpen}
                      aria-haspopup="menu"
                      aria-label="Open account menu"
                    >
                      <ProfileAvatar imageUrl={profileImageUrl} name={firstName} iconSize={16} />
                      {firstName && <span>{firstName}</span>}
                      <ChevronDown size={14} />
                    </button>
                    {ddOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setDdOpen(false)} />
                        <div className="dd-m" role="menu" onClick={() => { setDdOpen(false); setMenuOpen(false); }}>
                          <Link to="/account" role="menuitem"><UserRound size={15} /> My Account</Link>
                          <Link to="/profile" role="menuitem"><UserRound size={15} /> My Profile</Link>
                          <Link to="/addresses" role="menuitem"><MapPin size={15} /> Addresses</Link>
                          <Link to="/bookings" role="menuitem"><Ticket size={15} /> My Bookings</Link>
                          <Link to="/wishlist" role="menuitem"><Heart size={15} /> Wishlist</Link>
                          <Link to="/notifications" role="menuitem"><Bell size={15} /> Notifications</Link>
                          <button type="button" role="menuitem" onClick={signOut}>
                            <LogOut size={15} /> Logout
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="auth-cta-group">
                  <Link className="huw-btn navy sm nav-login-pill" to="/login" onClick={() => setMenuOpen(false)}>
                    <UserRound size={15} />
                    <span>Login / Sign Up</span>
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {menuOpen && (
            <button
              type="button"
              className="nav-backdrop"
              aria-label="Close navigation"
              onClick={() => setMenuOpen(false)}
            />
          )}
        </div>
      </header>

      <main id="main-content">
        <Outlet />
      </main>

      <footer className="huw-footer" aria-label="HotelUpWala footer">
        <div className="wrap footer-grid-5">
          <div className="footer-brand">
            <BrandLogo variant="footer" />
            <p>India&apos;s trusted hotel booking platform for corporate and leisure travellers.</p>
            <div className="footer-socials" aria-label="Social media">
              <a href="https://www.facebook.com" target="_blank" rel="noopener noreferrer" aria-label="Facebook">
                <Facebook size={15} />
              </a>
              <a href="https://www.instagram.com" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
                <Instagram size={15} />
              </a>
              <a href="https://www.youtube.com" target="_blank" rel="noopener noreferrer" aria-label="YouTube">
                <Youtube size={15} />
              </a>
              <a href="https://www.linkedin.com" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
                <Linkedin size={15} />
              </a>
            </div>
          </div>

          <nav className="footer-links" aria-labelledby="footer-quick-links">
            <h4 id="footer-quick-links">Quick Links</h4>
            <Link to="/">Home</Link>
            <Link to="/hotels">Hotels</Link>
            <Link to="/offers">Offers</Link>
            <Link to="/about">About Us</Link>
            <Link to="/contact">Contact Us</Link>
          </nav>

          <nav className="footer-links" aria-labelledby="footer-support">
            <h4 id="footer-support">Support</h4>
            <Link to="/faq">FAQs</Link>
            <Link to="/cancellation-policy">Cancellation Policy</Link>
            <Link to="/privacy-policy">Privacy Policy</Link>
            <Link to="/terms-conditions">Terms &amp; Conditions</Link>
            <Link to={auth.isAuthenticated ? '/support' : '/contact'}>Customer Support</Link>
          </nav>

          <nav className="footer-links" aria-labelledby="footer-services">
            <h4 id="footer-services">Our Services</h4>
            <Link to="/contact?subject=Corporate%20Booking">Corporate Booking</Link>
            <Link to="/contact?subject=Group%20Booking">Group Booking</Link>
            <Link to="/contact?subject=Banquet%20Booking">Banquet Booking</Link>
            <a href={`${VENDOR_PORTAL_URL}/vendor/register`}>Hotel Partner Program</a>
            <a href={`${VENDOR_PORTAL_URL}/vendor/register`}>List Your Hotel</a>
          </nav>

          <div className="footer-contact" aria-labelledby="footer-contact-heading">
            <h4 id="footer-contact-heading">Contact Us</h4>
            <a href={phoneHref} className="footer-contact-item">
              <Phone size={14} /> <span>{contact.phone}</span>
            </a>
            <a href={emailHref} className="footer-contact-item">
              <Mail size={14} /> <span>{contact.email}</span>
            </a>
            <div className="footer-contact-item">
              <MapPin size={14} /> <span>{contact.address}</span>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <div className="wrap footer-bottom-inner">
            <span>© {new Date().getFullYear()} HotelUpWala. All Rights Reserved. | Service Ready Hotels. Book Smart. Stay Happy.</span>
            <span className="footer-made-in">Made with <span aria-label="love" className="footer-heart">♥</span> in India</span>
            <button
              type="button"
              className="back-top"
              aria-label="Back to top"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              Back to Top <ArrowUp size={15} />
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}