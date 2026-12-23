import { useEffect } from 'react';
import { applySeoToDocument } from './hotelSeo.js';

export default function SeoHead({ seo }) {
  useEffect(() => {
    if (seo) applySeoToDocument(seo);
  }, [seo]);
  return null;
}
