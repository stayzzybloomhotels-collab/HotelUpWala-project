import { ArrowRight, Camera, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function HotelGallery({ images, hotelName }) {
  const [activeIndex, setActiveIndex] = useState(null);

  useEffect(() => {
    if (activeIndex === null) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setActiveIndex(null);
      if (event.key === 'ArrowLeft') setActiveIndex((current) => (current - 1 + images.length) % images.length);
      if (event.key === 'ArrowRight') setActiveIndex((current) => (current + 1) % images.length);
    };
    document.body.classList.add('gallery-open');
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('gallery-open');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeIndex, images.length]);

  if (!images.length) {
    return <div className="detail-gallery-empty"><span>{hotelName}</span><p>More photographs coming soon</p></div>;
  }

  const move = (step) => setActiveIndex((current) => (current + step + images.length) % images.length);
  const visible = images.slice(0, 5);

  return (
    <>
      <div className="hd-gallery-wrap">
        <div className={`hd-gallery hd-gallery-${visible.length}`}>
          {visible.map((image, index) => (
            <button
              type="button"
              key={`${image}-${index}`}
              className="hd-gallery-item"
              onClick={() => setActiveIndex(index)}
              aria-label={`View ${hotelName} photo ${index + 1}`}
            >
              <img src={image} alt={`${hotelName} view ${index + 1}`} loading={index === 0 ? 'eager' : 'lazy'} />
              {index === 0 && (
                <span className="hd-photo-count"><Camera size={15} /> 1 / {images.length}</span>
              )}
            </button>
          ))}
        </div>
        {images.length > 1 && (
          <button
            type="button"
            className="hd-view-all"
            onClick={() => setActiveIndex(0)}
            aria-label={`View all ${images.length} photos of ${hotelName}`}
          >
            View All Photos <ArrowRight size={16} />
          </button>
        )}
      </div>
      {activeIndex !== null && (
        <div className="gallery-lightbox" role="dialog" aria-modal="true" aria-label={`${hotelName} photo gallery`}>
          <button type="button" className="gallery-lightbox-close" onClick={() => setActiveIndex(null)} aria-label="Close gallery"><X size={22} /></button>
          <button type="button" className="gallery-lightbox-nav previous" onClick={() => move(-1)} aria-label="Previous photo"><ChevronLeft size={28} /></button>
          <img src={images[activeIndex]} alt={`${hotelName} view ${activeIndex + 1}`} />
          <button type="button" className="gallery-lightbox-nav next" onClick={() => move(1)} aria-label="Next photo"><ChevronRight size={28} /></button>
          <span className="gallery-lightbox-count">{activeIndex + 1} / {images.length}</span>
        </div>
      )}
    </>
  );
}