/**
 * Runs in <head> before first paint, independent of React hydration.
 * - Reduced-motion users get the still page (`html.still`).
 * - Otherwise `html.motion` turns on entrance effects, and an IntersectionObserver reveals `[data-rv]` blocks on scroll.
 * - Fail-safe: if the browser's animation clock is not advancing after 2.5 s (background tab, some headless
 *   screenshot tools), switch to `html.still`, which shows every element in its final, fully visible state.
 */
export const MOTION_SCRIPT = `(function(){var d=document.documentElement;try{
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('still');return;}
d.classList.add('motion');
function reveal(){var els=document.querySelectorAll('[data-rv]:not(.in)');
if(!('IntersectionObserver' in window)){for(var i=0;i<els.length;i++)els[i].classList.add('in');return;}
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;var el=e.target;
el.style.transitionDelay=(el.getAttribute('data-rv-delay')||0)+'ms';el.classList.add('in');io.unobserve(el);});},
{rootMargin:'0px 0px -8% 0px',threshold:0.08});for(var j=0;j<els.length;j++)io.observe(els[j]);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',reveal);else reveal();
setTimeout(function(){var a=document.getAnimations?document.getAnimations():[];
for(var i=0;i<a.length;i++){if(a[i].playState==='running'&&!a[i].currentTime){d.classList.add('still');break;}}},2500);
}catch(e){d.classList.add('still');}})();`;
