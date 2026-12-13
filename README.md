Owner backup for #23. Archived separately from the application branches. The bundle contains seven branches and their complete Git history (57 commits). It is independent of the development workspace.

Download retirement-candidates.bundle and verify its SHA-256 digest:

`6e2f00f30b770e990fd2132a82760d9784a6da432e94111cd8bc6b8cb7d625b6`

Restore into a new empty directory from the directory containing the downloaded file:

```sh
git init --bare restored.git
git -C restored.git bundle verify ../retirement-candidates.bundle
git -C restored.git fetch ../retirement-candidates.bundle 'refs/remotes/origin/*:refs/heads/*' 'refs/heads/*:refs/heads/*'
git -C restored.git fsck --full --strict
git -C restored.git branch -v
```

Archived tips:

```
5af364dca347324e70bb2f5c12a37b03d88b44b8 refs/remotes/origin/ci/16-sonar-readonly-report
0bbf02c4bf538bb1b6ce677553b60e3a64f2a9f9 refs/remotes/origin/test/16-sonar-gate-pass
cb4b9ee3b265bda727baaa0c942acbeacf64d0e5 refs/remotes/origin/test/16-sonar-gate-duplication
3629db0fd01f7b8de0c613faacb1888d2763227f refs/remotes/origin/test/17-sonar-under-covered
413506edb5d088fa7f0563c7bfcf88689569db56 refs/remotes/origin/spike/21-xcuitest
589c0617475e92e6814fc714e3234da06d72b600 refs/remotes/origin/test/21-maestro-controls
66b837f70b34399e86b9dd2514d00c5d6b2156ef refs/heads/test/22-sonar-isolation
```
