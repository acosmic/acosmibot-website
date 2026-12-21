import { inviteUrl } from '@/lib/runtimeConfig';
import { useLocation } from 'react-router-dom';
import { PublicNav } from '@/components/layout/PublicNav';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { BlogContent } from './BlogContent';
import './blog.css';

export default function BlogPage() {
  const path = useLocation().pathname.replace(/\/$/, '').toLowerCase();
  return (
    <div className="blog-page">
      <PublicNav variant="observatory" />
      <BlogContent key={path} path={path} invite={inviteUrl()} />
      <SiteFooter />
    </div>
  );
}
