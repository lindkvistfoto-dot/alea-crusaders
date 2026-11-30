// The Pages Git integration checks out a delivery commit. Only the static,
// already tested application is copied to its output directory.
import {cpSync, readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const source = JSON.parse(readFileSync('candidate.json', 'utf8'));
const {CF_PAGES, CF_PAGES_BRANCH: branch, CF_PAGES_COMMIT_SHA: hosting, CF_PAGES_URL: url} = process.env;
const git = ref => execFileSync('git', ['rev-parse', ref], {encoding:'utf8'}).trim();
if (CF_PAGES !== '1' || !/^[a-f0-9]{40}$/.test(hosting) ||
    !/^https:\/\/[0-9a-f]{8}\.alea-crusaders\.pages\.dev\/?$/.test(url) ||
    branch !== 'olympia/preview/pr-' + source.release_pr + '-' + git('HEAD^{tree}').slice(0,16) ||
    git('HEAD') !== hosting || !/^[0-9a-f]{40}$/.test(source.source_sha)) {
  throw Error('The Pages preview origin, branch or hosting commit does not match the package.');
}
cpSync('site', 'dist', {recursive:true, errorOnExist:true, force:false});
writeFileSync('dist/deployment-manifest.json', JSON.stringify({
  ...source, environment:'preview', branch, hosting_sha:hosting, deployment_url:new URL(url).origin
}) + '\n');
