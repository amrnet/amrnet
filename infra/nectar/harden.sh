#!/usr/bin/env bash
# Baseline hardening for every Nectar node.
# Port 22 is open to the internet in the amrnet-ssh security group, so password
# authentication is off and fail2ban rate-limits whatever knocks.
#
#   ./harden.sh

. "$(dirname "$0")/common.sh"
require_ubuntu_jammy

step "Installing unattended-upgrades and fail2ban"
apt_quiet update
apt_quiet install unattended-upgrades fail2ban

step "Enabling unattended security upgrades"
sudo tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF

step "Disabling password and root SSH login"
sudo tee /etc/ssh/sshd_config.d/10-amrnet.conf >/dev/null <<'CONF'
PasswordAuthentication no
ChallengeResponseAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
X11Forwarding no
MaxAuthTries 3
CONF
sudo sshd -t || die "sshd config is invalid; not restarting"
sudo systemctl restart ssh

step "Configuring fail2ban for sshd"
sudo tee /etc/fail2ban/jail.d/amrnet-sshd.conf >/dev/null <<'CONF'
[sshd]
enabled  = true
backend  = systemd
maxretry = 4
findtime = 10m
bantime  = 1h
CONF
sudo systemctl enable --now fail2ban
sudo systemctl restart fail2ban

step "Done"
info "sshd:     $(systemctl is-active ssh)"
info "fail2ban: $(systemctl is-active fail2ban)"
