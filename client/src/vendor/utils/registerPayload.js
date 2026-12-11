/**
 * Body for POST /vendor/auth/register. The form no longer asks for an account holder
 * name, but the API still requires `name`, so the property name stands in for it until
 * the partner edits their profile.
 */
export function buildVendorRegisterPayload(values) {
  const businessName = values.businessName.trim();
  return {
    name: businessName.slice(0, 100),
    email: values.email.trim(),
    mobile: values.mobile.trim(),
    password: values.password,
    businessName,
    businessEmail: values.businessEmail?.trim() || undefined,
    businessMobile: values.businessMobile?.trim() || undefined,
    acceptTerms: true,
  };
}