#!/usr/bin/env bash
# One-time setup for the three dedicated Firebase Hosting projects.
# Run in an administrator-authenticated Cloud Shell after reviewing the PRs.
# No stored keys, database access grants, billing changes, or application deployment.
set -euo pipefail
command -v gcloud >/dev/null
command -v jq >/dev/null
projects=(shinseikatsu-a8922 meallife futarikakeibo-f281b)
numbers=(648692031563 43116334429 934078784519)
repos=(tyr-ui/newlife-app tyr-ui/MealLife tyr-ui/futari-kakeibo)
repo_ids=(1474403092 1474491403 1476769754)
workflows=(verify.yml ci.yml verify.yml)
owner_id=298743656
pool=github-hosting-auto
provider=github-main-ci
sa=github-hosting-auto
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
roles=(roles/firebasehosting.admin roles/serviceusage.apiKeysViewer roles/serviceusage.serviceUsageConsumer)
for i in "${!projects[@]}"; do
  project="${projects[i]}"
  number="$(gcloud projects describe "$project" --format='value(projectNumber)')"
  [[ "$number" == "${numbers[i]}" ]] || { echo "Unexpected project number for $project; stop." >&2; exit 1; }
  billing="$(gcloud billing projects describe "$project" --format='value(billingEnabled)')"
  [[ "${billing,,}" == false ]] || { echo "Billing enabled or unknown for $project; stop." >&2; exit 1; }
  enabled="$(gcloud services list --enabled --project="$project" --format='value(config.name)')"
  for service in iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com firebasehosting.googleapis.com; do
    grep -Fxq "$service" <<<"$enabled" || { echo "$service is not enabled in $project; stop." >&2; exit 1; }
  done
  printf 'Verified %s (%s), billing disabled.\n' "$project" "$number"
done
printf 'Create separate keyless Hosting-only identities for these three projects? Type SETUP: '
read -r approval
[[ "$approval" == SETUP ]] || exit 1
for i in "${!projects[@]}"; do
  project="${projects[i]}"
  number="${numbers[i]}"
  repo="${repos[i]}"
  repo_id="${repo_ids[i]}"
  workflow="${workflows[i]}"
  email="$sa@$project.iam.gserviceaccount.com"
  principal="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/$repo_id"
  condition="assertion.repository_owner_id == '$owner_id' && assertion.repository_id == '$repo_id' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '$repo/.github/workflows/$workflow@refs/heads/main' && assertion.event_name == 'push'"
  # The old manual-deployment pool/provider/account is never edited.
  pools="$(gcloud iam workload-identity-pools list --location=global --project="$project" --format=json)"
  if ! jq -e --arg p "/workloadIdentityPools/$pool" 'any(.[]; .name | endswith($p))' <<<"$pools" >/dev/null; then
    gcloud iam workload-identity-pools create "$pool" --location=global --project="$project" --display-name='GitHub auto Hosting only' --quiet
  fi
  current_pool="$(gcloud iam workload-identity-pools describe "$pool" --location=global --project="$project" --format=json)"
  jq -e '.state == "ACTIVE" and (.disabled != true)' <<<"$current_pool" >/dev/null
  providers="$(gcloud iam workload-identity-pools providers list --workload-identity-pool="$pool" --location=global --project="$project" --format=json)"
  jq -e --arg p "/providers/$provider" 'length == 0 or (length == 1 and (.[0].name | endswith($p)))' <<<"$providers" >/dev/null
  if jq -e 'length == 0' <<<"$providers" >/dev/null; then
    gcloud iam workload-identity-pools providers create-oidc "$provider" --location=global --workload-identity-pool="$pool" --project="$project" --display-name='Successful main CI Hosting' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
  fi
  existing="$(gcloud iam workload-identity-pools providers describe "$provider" --workload-identity-pool="$pool" --location=global --project="$project" --format=json)"
  jq -e --arg c "$condition" '.state == "ACTIVE" and (.disabled != true) and .attributeCondition == $c and .oidc.issuerUri == "https://token.actions.githubusercontent.com" and ((.oidc.allowedAudiences // []) | length == 0) and .attributeMapping == {"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"}' <<<"$existing" >/dev/null
  accounts="$(gcloud iam service-accounts list --project="$project" --format=json)"
  if ! jq -e --arg e "$email" 'any(.[]; .email == $e)' <<<"$accounts" >/dev/null; then
    gcloud iam service-accounts create "$sa" --project="$project" --display-name='GitHub auto Hosting only' --quiet
  fi
  account="$(gcloud iam service-accounts describe "$email" --project="$project" --format=json)"
  jq -e '.disabled != true' <<<"$account" >/dev/null
  keys="$(gcloud iam service-accounts keys list --iam-account="$email" --managed-by=user --project="$project" --format=json)"
  jq -e 'length == 0' <<<"$keys" >/dev/null
  project_policy="$(gcloud projects get-iam-policy "$project" --format=json)"
  jq -e --arg member "serviceAccount:$email" 'all(.bindings[] | select(any(.members[]; . == $member)); (.condition == null) and (.role == "roles/firebasehosting.admin" or .role == "roles/serviceusage.apiKeysViewer" or .role == "roles/serviceusage.serviceUsageConsumer"))' <<<"$project_policy" >/dev/null
  account_policy="$(gcloud iam service-accounts get-iam-policy "$email" --project="$project" --format=json)"
  jq -e --arg p "$principal" 'all(.bindings[]?; .role == "roles/iam.workloadIdentityUser" and .condition == null and all(.members[]; . == $p))' <<<"$account_policy" >/dev/null
  for role in "${roles[@]}"; do
    gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$email" --role="$role" --condition=None --quiet >/dev/null
  done
  gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" --role=roles/iam.workloadIdentityUser --member="$principal" --condition=None --quiet >/dev/null
  printf 'SETUP_OK: %s\n' "$project"
done
printf 'All three Hosting identities configured. No deployment performed.\n'
