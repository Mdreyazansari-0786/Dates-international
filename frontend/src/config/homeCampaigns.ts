/**
 * Homepage campaign banner ("Winter Layers"). Every photo is an on-model photo of a real DATES product in the
 * catalogue; the homepage reads each product's current name and price by slug, and the photo links to its product
 * page. If a product is unpublished, its photo links to the matching jackets page instead and no price is shown.
 * Photos: frontend/public/images (AVIF/WebP sizes are generated next to each .jpg).
 */
export interface EditLook {
  slug: string; // product slug in Firestore
  name: string; // shown only until the live name arrives
  shop: { label: string; href: string };
  image: { src: string; alt: string; position?: string };
}

export const LAYERS_CAMPAIGN = {
  kicker: 'Winter Layers',
  headline: 'Layer up. Feel free.',
  text: 'Puffers, windcheaters and sherpa denim for women, men and kids, each finished with the gold DATES crest.',
  looks: [
    {
      slug: 'quilted-puffer-jacket-women', name: 'Quilted Puffer Jacket',
      shop: { label: "Women's jackets", href: '/shop/women/jackets' },
      image: { src: '/images/women/women-puffer-model.jpg', alt: 'Woman wearing the DATES Quilted Puffer Jacket in green on a snowy terrace', position: '50% 30%' },
    },
    {
      slug: 'hooded-windcheater-men', name: 'Hooded Windcheater',
      shop: { label: "Men's windcheaters", href: '/shop/men/windcheaters' },
      image: { src: '/images/men/men-windcheater-model-1.jpg', alt: 'Man wearing the DATES Hooded Windcheater by a river', position: '50% 28%' },
    },
    {
      slug: 'kids-denim-sherpa-jacket-kids', name: 'Kids Denim Sherpa Jacket',
      shop: { label: "Kids' jackets", href: '/shop/kids/jackets' },
      image: { src: '/images/kids/kids-denim-sherpa-model.jpg', alt: 'Boy wearing the DATES Kids Denim Sherpa Jacket in a park', position: '50% 28%' },
    },
  ] satisfies EditLook[],
};
