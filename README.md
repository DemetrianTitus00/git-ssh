# Git SSH

A command-line utility that helps users quickly configure and manage Git SSH authentication for GitHub repositories.

## Overview

Git SSH simplifies the process of setting up SSH access for GitHub by automating key generation, configuration, and connection validation. It provides an interactive experience for users who want to securely authenticate with GitHub without manually editing SSH configuration files.

## Features

- Generate a new SSH key pair
- Configure GitHub SSH authentication
- Detect existing SSH keys
- Validate GitHub SSH connectivity
- Interactive command-line experience
- Cross-platform support (Windows, macOS, Linux)

## Prerequisites

Before running the application, ensure the following are installed:

- Node.js 18 or later
- npm 9 or later
- Git
- OpenSSH

Verify installation:

```bash
node --version
npm --version
git --version
ssh -V