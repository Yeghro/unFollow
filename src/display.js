import { nip19 } from 'nostr-tools';

const PROFILE_URL_BASE = 'https://jumble.social/users/';

// "Last note: 2025-01-31 (~9 months ago)" or "No notes found"
function describeLastNote(createdAt) {
  if (!createdAt) return "Last note: none found on connected relays";
  const date = new Date(createdAt * 1000).toISOString().slice(0, 10);
  const months = Math.floor((Date.now() / 1000 - createdAt) / (30 * 24 * 60 * 60));
  return `Last note: ${date} (~${months} months ago)`;
}

function appendLastNote(listItem, createdAt) {
  const note = document.createElement("p");
  note.textContent = describeLastNote(createdAt);
  note.style.color = "rgb(193, 177, 148)";
  listItem.appendChild(note);
}

export function updateUserProfileCard(profile) {
  const profileData = JSON.parse(profile.content);
  // console.log("Parsed profile:", profileData);
  const userProfileCard = document.getElementById("userProfileCard");
  const userName = document.getElementById("userName");
  const userBio = document.getElementById("userBio");
  const userPicture = document.getElementById("userPicture");
  const readMoreButton = document.getElementById("readMoreButton");
  const nip5 = document.getElementById("nip05");
  const webSiteUrl = document.getElementById("webSiteUrl");
  const fullBio = profileData.about || "No bio provided";

  userName.textContent = profileData.name || "No name provided";
  userPicture.src =
    profileData.picture ||
    "https://yeghro.com/wp-content/uploads/2024/03/nostr-300x300.webp";
  const website = profileData.website;
  if (website) {
    // Untrusted profile data: only link http(s), so javascript: URLs can't run
    let isWebUrl = false;
    try {
      isWebUrl = ["http:", "https:"].includes(new URL(website).protocol);
    } catch {}
    let content = website;
    if (isWebUrl) {
      content = document.createElement("a");
      content.href = website;
      content.target = "_blank";
      content.rel = "noopener noreferrer";
      content.textContent = website;
    }
    webSiteUrl.replaceChildren("Website: ", content);
  } else {
    webSiteUrl.textContent = "Website: No URL provided";
  }
  userBio.classList.remove("expanded"); // reset from any previous profile
  userBio.textContent =
    fullBio.length > 100 ? fullBio.substring(0, 100) + "..." : fullBio;
  nip5.textContent = profileData.nip05 || "No NIP-05 identifier";

  if (fullBio.length > 100) {
    // Show "Read more" if bio is long
    readMoreButton.style.display = "inline";
    readMoreButton.onclick = function () {
      userBio.textContent = fullBio;
      userBio.classList.add("expanded");
      readMoreButton.style.display = "none";
      // Keep keyboard focus nearby now that the button is gone
      userBio.tabIndex = -1;
      userBio.focus();
    };
  } else {
    readMoreButton.style.display = "none";
  }

  userProfileCard.style.display = "block";
}

export function openTab(tabName) {
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    const selected = tab.dataset.tab === tabName;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    // "until-found" keeps hidden panels searchable; older browsers just hide them
    document.getElementById(tab.dataset.tab).hidden = selected ? false : "until-found";
  }
}

export function displayPubkeyInformation(
  totalPubkeys,
  nonActivePubkeys,
  inactiveNpubs,
  activePubkeys,
  followedKind0,
  lastNotes = new Map()
) {
  // console.log("Displaying pubkey information...");
  // console.log("Total Pubkeys:", totalPubkeys);
  // console.log("Non-active Pubkeys:", nonActivePubkeys);
  // console.log("Inactive Npubs:", inactiveNpubs);
  // console.log("Active Pubkeys:", activePubkeys);
  // console.log("Followed Kind 0:", followedKind0);

  const tabContainer = document.getElementById("tab-container");
  tabContainer.style.display = "block";

  document.getElementById(
    "totalPubkeys"
  ).textContent = `Total Pubkeys Found: ${totalPubkeys}`;

  const nonActivePubkeysList = document.getElementById("nonActivePubkeys");
  const nonActiveNpubsList = document.getElementById("nonActiveNpubs");
  nonActivePubkeysList.replaceChildren(); // Clear previous list
  nonActiveNpubsList.replaceChildren(); // Clear previous list

  nonActivePubkeys.forEach((pubkey) => {
    const listItem = document.createElement("li");
    const link = document.createElement("a");
    link.href = `${PROFILE_URL_BASE}${nip19.npubEncode(pubkey)}`;
    link.target = "_blank";
    link.textContent = pubkey;
    link.classList.add("pubkey-link");
    listItem.appendChild(link);
    listItem.classList.add("pubkey-item");

    // Find the associated kind 0 event to display name and nip05
    const kind0Event = followedKind0.get(pubkey);
    if (kind0Event) {
      // console.log(`Found kind 0 event for pubkey: ${pubkey}`, kind0Event);
      const content = JSON.parse(kind0Event.content);
      const name = content.name || "N/A";
      const nip05 = content.nip05 || "N/A";
      const info = document.createElement("p");
      info.textContent = `Name: ${name}, nip05: ${nip05}`;
      info.style.color = "rgb(193, 177, 148)";
      listItem.appendChild(info);
    } else {
      // console.log(`No kind 0 event found for pubkey: ${pubkey}`);
    }

    appendLastNote(listItem, lastNotes.get(pubkey));
    nonActivePubkeysList.appendChild(listItem);
  });

  // Create a Map to store npub to pubkey associations
  const npubToPubkeyMap = new Map();

  // Populate the npubToPubkeyMap
  inactiveNpubs.forEach(npub => {
    try {
      const pubkey = nip19.decode(npub).data;
      npubToPubkeyMap.set(npub, pubkey);
    } catch (error) {
      console.error(`Error decoding npub ${npub}:`, error);
    }
  });

  // Ensure inactiveNpubs is an array before iterating
  if (Array.isArray(inactiveNpubs)) {
    inactiveNpubs.forEach((npub) => {
      const listItem = document.createElement("li");
      const link = document.createElement("a");
      link.href = `${PROFILE_URL_BASE}${npub}`;
      link.target = "_blank";
      link.textContent = npub;
      link.classList.add("pubkey-link");
      listItem.appendChild(link);
      listItem.classList.add("pubkey-item");

      // Get the corresponding pubkey for this npub
      const pubkey = npubToPubkeyMap.get(npub);
      
      // Find the associated kind 0 event using the pubkey
      if (pubkey) {
        const kind0Event = followedKind0.get(pubkey);
        if (kind0Event) {
          try {
            const content = JSON.parse(kind0Event.content);
            const name = content.name || "N/A";
            const nip05 = content.nip05 || "N/A";
            const info = document.createElement("p");
            info.textContent = `Name: ${name}, nip05: ${nip05}`;
            info.style.color = "rgb(193, 177, 148)";
            listItem.appendChild(info);
          } catch (error) {
            console.error(`Error parsing kind0 event for npub ${npub}:`, error);
          }
        }
      }

      appendLastNote(listItem, lastNotes.get(pubkey));
      nonActiveNpubsList.appendChild(listItem);
    });
  } else {
    console.error("inactiveNpubs is not an array:", inactiveNpubs);
  }

  // Totals sit outside the lists: only <li> is valid inside <ul>
  document.getElementById(
    "nonActivePubkeysTotal"
  ).textContent = `Total Non-Active Pubkeys: ${nonActivePubkeys.length}`;
  document.getElementById("nonActiveNpubsTotal").textContent = `Total Non-Active Npubs: ${
    Array.isArray(inactiveNpubs) ? inactiveNpubs.length : 0
  }`;

  // console.log("Display update complete.");
}
