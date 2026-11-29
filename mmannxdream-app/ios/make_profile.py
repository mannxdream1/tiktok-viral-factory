#!/usr/bin/env python3
"""Make MmannXdream-iOS.mobileconfig: a Web Clip profile that adds a full-screen MmannXdream app icon to an iPhone/iPad
home screen, pointing at the GitHub Pages site. Usage: make_profile.py <site-url> <icon.png> <out.mobileconfig>"""
import base64, plistlib, sys, uuid
site, icon, out = sys.argv[1:4]
clip = {"PayloadType": "com.apple.webClip.managed", "PayloadVersion": 1, "PayloadIdentifier": "io.github.mannxdream1.mmannxdream.webclip",
        "PayloadUUID": str(uuid.uuid5(uuid.NAMESPACE_URL, site + "#clip")).upper(), "PayloadDisplayName": "MmannXdream",
        "Label": "MmannXdream", "URL": site, "Icon": open(icon, "rb").read(), "FullScreen": True, "IsRemovable": True, "Precomposed": True}
profile = {"PayloadType": "Configuration", "PayloadVersion": 1, "PayloadIdentifier": "io.github.mannxdream1.mmannxdream",
           "PayloadUUID": str(uuid.uuid5(uuid.NAMESPACE_URL, site)).upper(), "PayloadDisplayName": "MmannXdream app",
           "PayloadDescription": "Adds the MmannXdream app to your Home Screen. It opens " + site + " full-screen. No other settings are changed.",
           "PayloadOrganization": "MmannXdream", "PayloadRemovalDisallowed": False, "PayloadContent": [clip]}
with open(out, "wb") as f: plistlib.dump(profile, f)
print("wrote", out)
