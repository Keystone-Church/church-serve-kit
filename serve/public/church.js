// Made by setup/apply.mjs from church.config.json. Don't edit here: change church.config.json and run it again.
window.CHURCH = {
  "name": "Your Church",
  "short": "Your Church",
  "website": "",
  "appName": "Serve",
  "musicFolder": "Worship Music",
  "areas": [
    {
      "id": "welcome",
      "name": "Front of house",
      "positions": [
        {
          "id": "greeter",
          "name": "Greeter",
          "count": 1,
          "time": "before"
        },
        {
          "id": "announcements",
          "name": "Announcements",
          "count": 1,
          "time": "brief"
        },
        {
          "id": "offering",
          "name": "Offering",
          "count": 1,
          "time": "brief"
        }
      ]
    },
    {
      "id": "production",
      "name": "Production",
      "positions": [
        {
          "id": "audio",
          "name": "Audio board",
          "count": 1,
          "time": "during"
        },
        {
          "id": "computer",
          "name": "Slides computer",
          "count": 1,
          "time": "during"
        }
      ]
    },
    {
      "id": "safety",
      "name": "Safety",
      "positions": [
        {
          "id": "security",
          "name": "Security",
          "count": 1,
          "time": "during"
        }
      ]
    },
    {
      "id": "kids",
      "name": "Kids",
      "kids": true,
      "positions": [
        {
          "id": "kids-teacher",
          "name": "Teacher",
          "count": 2,
          "time": "during"
        }
      ]
    },
    {
      "id": "cleaning",
      "name": "Cleaning team",
      "positions": [
        {
          "id": "cleaning",
          "name": "Cleaning",
          "count": 1,
          "time": "after"
        }
      ]
    }
  ],
  "kids": {
    "enabled": true,
    "program": "Kids",
    "rooms": [
      {
        "id": "kids",
        "name": "Kids",
        "short": "Kids"
      }
    ]
  }
};
