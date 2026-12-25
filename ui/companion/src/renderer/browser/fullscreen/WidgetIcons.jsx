import {WebSiteIcon} from '../pages/WebSiteIcon';

export function Icon({name}) {
  return <svg aria-hidden="true" className="ico"><use href={'#'+(name.startsWith('w-')?name:'i-'+name)}/></svg>;
}
export function Fav({url,label,favicon,fallbackWhileLoading}) {
  return <span className="fv"><WebSiteIcon url={url} label={label} favicon={favicon} fallbackWhileLoading={fallbackWhileLoading}/></span>;
}
